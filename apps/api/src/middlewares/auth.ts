import type { Request, Response, NextFunction } from "express";
import { getAuth, clerkClient } from "@clerk/express";
import { eq } from "drizzle-orm";
import { db, usersTable, type User } from "@workspace/db";
import { resetMonthlyCounterIfNeeded } from "../lib/quotas";
import { adminEmails, authMode } from "../lib/env";

/**
 * The one account used when Clerk is not configured. It is on the pro plan
 * so the plan limits don't get in the way of trying the app.
 */
export const LOCAL_USER = {
  id: "local_demo_user",
  email: "demo@example.com",
  name: "Demo user",
} as const;

function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return adminEmails().has(email.toLowerCase());
}

/**
 * If the user has a `planOverrideUntil` set in the past, downgrade them
 * back to `free` and clear the override. Returns the (possibly updated) user.
 */
async function expirePlanOverrideIfNeeded(user: User): Promise<User> {
  if (!user.planOverrideUntil) return user;
  if (user.planOverrideUntil.getTime() > Date.now()) return user;
  // Don't trample a real paid subscription. If the user has an active Stripe
  // subscription, only clear the override marker and keep their plan intact.
  const hasActiveStripe =
    user.stripeSubscriptionId &&
    (user.subscriptionStatus === "active" || user.subscriptionStatus === "trialing");
  const newPlan = hasActiveStripe ? user.plan : "free";
  const [updated] = await db
    .update(usersTable)
    .set({ plan: newPlan, planOverrideUntil: null })
    .where(eq(usersTable.id, user.id))
    .returning();
  return updated ?? user;
}

export async function ensureLocalUser(): Promise<User> {
  const role = isAdminEmail(LOCAL_USER.email) ? "admin" : "user";
  const [user] = await db
    .insert(usersTable)
    .values({ ...LOCAL_USER, plan: "pro", role })
    .onConflictDoUpdate({ target: usersTable.id, set: { role } })
    .returning();
  return user!;
}

async function loadClerkUser(req: Request, userId: string): Promise<User | undefined> {
  let [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId));

  if (!user) {
    let email = "";
    let name: string | null = null;
    try {
      const clerkUser = await clerkClient.users.getUser(userId);
      email =
        clerkUser.primaryEmailAddress?.emailAddress ??
        clerkUser.emailAddresses[0]?.emailAddress ??
        "";
      name =
        [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(" ") ||
        clerkUser.username ||
        null;
    } catch (err) {
      req.log.warn({ err }, "Failed to fetch Clerk user");
    }
    const role = isAdminEmail(email) ? "admin" : "user";
    [user] = await db
      .insert(usersTable)
      .values({ id: userId, email, name, plan: "free", role })
      .onConflictDoUpdate({
        target: usersTable.id,
        set: { email, name, role },
      })
      .returning();
  } else if (isAdminEmail(user.email) && user.role !== "admin") {
    const [promoted] = await db
      .update(usersTable)
      .set({ role: "admin" })
      .where(eq(usersTable.id, user.id))
      .returning();
    if (promoted) user = promoted;
  }
  return user;
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  let user: User | undefined;
  if (authMode() === "local") {
    [user] = await db.select().from(usersTable).where(eq(usersTable.id, LOCAL_USER.id));
    user ??= await ensureLocalUser();
  } else {
    const userId = getAuth(req)?.userId;
    if (!userId) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    user = await loadClerkUser(req, userId);
  }

  if (user) {
    user = await expirePlanOverrideIfNeeded(user);
    user = await resetMonthlyCounterIfNeeded(user);
  }

  if (user?.banned) {
    res.status(403).json({ error: "Account suspended" });
    return;
  }

  req.appUser = user;
  next();
}

export async function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  if (!req.appUser) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  if (req.appUser.role !== "admin") {
    res.status(403).json({ error: "Forbidden: admin only" });
    return;
  }
  next();
}
