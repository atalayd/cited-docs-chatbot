import { and, eq, lt, sql } from "drizzle-orm";
import { db, usersTable, type User } from "@workspace/db";

export const PLAN_QUOTAS = {
  free: {
    knowledgeBases: 2,
    documentsPerKb: 5,
    monthlyMessages: 100,
  },
  pro: {
    knowledgeBases: 50,
    documentsPerKb: 200,
    monthlyMessages: 10_000,
  },
} as const;

export type Plan = keyof typeof PLAN_QUOTAS;

export function quotasFor(plan: string) {
  return PLAN_QUOTAS[(plan as Plan) ?? "free"] ?? PLAN_QUOTAS.free;
}

/**
 * Reset a user's monthly counter when their period_start is in a previous
 * UTC calendar month. Safe to call from any request path (auth middleware
 * or public chat). Returns the (possibly refreshed) user.
 */
export async function resetMonthlyCounterIfNeeded(user: User): Promise<User> {
  const now = new Date();
  const sameMonth =
    user.monthPeriodStart.getUTCFullYear() === now.getUTCFullYear() &&
    user.monthPeriodStart.getUTCMonth() === now.getUTCMonth();
  if (sameMonth) return user;
  const startOfMonth = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
  );
  const [updated] = await db
    .update(usersTable)
    .set({ monthlyMessagesUsed: 0, monthPeriodStart: startOfMonth })
    .where(
      and(
        eq(usersTable.id, user.id),
        lt(usersTable.monthPeriodStart, startOfMonth),
      ),
    )
    .returning();
  return updated ?? user;
}

/**
 * Atomically increment monthlyMessagesUsed if it is still below the user's
 * plan limit. Returns true on success, false when the quota is already
 * exhausted (caller should respond 429).
 */
export async function tryConsumeMessageQuota(userId: string): Promise<boolean> {
  // Use SQL CASE to look up the per-plan limit so the entire check + increment
  // happens in one statement (no read-modify-write race).
  // Inline the per-plan limits as raw integer literals. We can't use
  // parameter placeholders here: when both CASE branches are anonymous
  // parameters, Postgres can't infer their type, and the surrounding
  // `monthly_messages_used < <case>` comparison fails to plan.
  const free = PLAN_QUOTAS.free.monthlyMessages;
  const pro = PLAN_QUOTAS.pro.monthlyMessages;
  const limitExpr = sql.raw(`(CASE plan WHEN 'pro' THEN ${pro} ELSE ${free} END)`);

  const updated = await db
    .update(usersTable)
    .set({ monthlyMessagesUsed: sql`${usersTable.monthlyMessagesUsed} + 1` })
    .where(
      and(
        eq(usersTable.id, userId),
        sql`${usersTable.monthlyMessagesUsed} < ${limitExpr}`,
      ),
    )
    .returning({ id: usersTable.id });
  return updated.length > 0;
}
