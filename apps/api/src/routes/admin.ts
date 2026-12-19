import { Router, type IRouter } from "express";
import { and, desc, eq, gte, ilike, or, sql } from "drizzle-orm";
import { z } from "zod";
import { nanoid } from "nanoid";
import {
  db,
  usersTable,
  knowledgeBasesTable,
  documentsTable,
  chatMessagesTable,
  redemptionCodesTable,
  codeRedemptionsTable,
} from "@workspace/db";
import { requireAuth, requireAdmin } from "../middlewares/auth";

const router: IRouter = Router();

router.use("/admin", requireAuth, requireAdmin);

// -------------------------------------------------------------------------
// GET /admin/stats — dashboard overview
// -------------------------------------------------------------------------
router.get("/admin/stats", async (_req, res): Promise<void> => {
  const now = new Date();
  const startOfDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const [
    [{ count: totalUsers }],
    [{ count: usersToday }],
    [{ count: usersWeek }],
    [{ count: proUsers }],
    [{ count: bannedUsers }],
    [{ count: totalKbs }],
    [{ count: publicKbs }],
    [{ count: totalDocs }],
    [{ count: totalMessages }],
    [{ count: messagesToday }],
    [{ count: activeCodes }],
  ] = await Promise.all([
    db.select({ count: sql<number>`count(*)::int` }).from(usersTable),
    db.select({ count: sql<number>`count(*)::int` }).from(usersTable).where(gte(usersTable.createdAt, startOfDay)),
    db.select({ count: sql<number>`count(*)::int` }).from(usersTable).where(gte(usersTable.createdAt, sevenDaysAgo)),
    db.select({ count: sql<number>`count(*)::int` }).from(usersTable).where(eq(usersTable.plan, "pro")),
    db.select({ count: sql<number>`count(*)::int` }).from(usersTable).where(eq(usersTable.banned, true)),
    db.select({ count: sql<number>`count(*)::int` }).from(knowledgeBasesTable),
    db.select({ count: sql<number>`count(*)::int` }).from(knowledgeBasesTable).where(eq(knowledgeBasesTable.isPublic, true)),
    db.select({ count: sql<number>`count(*)::int` }).from(documentsTable),
    db.select({ count: sql<number>`count(*)::int` }).from(chatMessagesTable),
    db.select({ count: sql<number>`count(*)::int` }).from(chatMessagesTable).where(gte(chatMessagesTable.createdAt, startOfDay)),
    db.select({ count: sql<number>`count(*)::int` }).from(redemptionCodesTable),
  ]);

  res.json({
    users: { total: totalUsers, today: usersToday, week: usersWeek, pro: proUsers, banned: bannedUsers },
    knowledgeBases: { total: totalKbs, public: publicKbs },
    documents: { total: totalDocs },
    messages: { total: totalMessages, today: messagesToday },
    codes: { total: activeCodes },
    flags: {
      mockMode: !process.env.OPENAI_API_KEY,
      stripeEnabled: Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_ID_PRO),
      resendEnabled: Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL),
    },
  });
});

// -------------------------------------------------------------------------
// GET /admin/users — list with search + pagination
// -------------------------------------------------------------------------
const ListUsersQuery = z.object({
  q: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
router.get("/admin/users", async (req, res): Promise<void> => {
  const parsed = ListUsersQuery.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { q, limit, offset } = parsed.data;
  const where = q
    ? or(ilike(usersTable.email, `%${q}%`), ilike(usersTable.name, `%${q}%`), ilike(usersTable.id, `%${q}%`))
    : undefined;

  const rows = await db
    .select({
      id: usersTable.id,
      email: usersTable.email,
      name: usersTable.name,
      plan: usersTable.plan,
      role: usersTable.role,
      banned: usersTable.banned,
      featureFlags: usersTable.featureFlags,
      planOverrideUntil: usersTable.planOverrideUntil,
      monthlyMessagesUsed: usersTable.monthlyMessagesUsed,
      createdAt: usersTable.createdAt,
      kbCount: sql<number>`(select count(*)::int from ${knowledgeBasesTable} where ${knowledgeBasesTable.userId} = ${usersTable.id})`,
    })
    .from(usersTable)
    .where(where)
    .orderBy(desc(usersTable.createdAt))
    .limit(limit)
    .offset(offset);

  const [{ count: total }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(usersTable)
    .where(where ?? sql`true`);

  res.json({
    items: rows.map((r) => ({
      ...r,
      planOverrideUntil: r.planOverrideUntil?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
    })),
    total,
    limit,
    offset,
  });
});

// -------------------------------------------------------------------------
// PATCH /admin/users/:id — update plan/role/flags/ban/notes
// -------------------------------------------------------------------------
const PatchUserBody = z.object({
  plan: z.enum(["free", "pro"]).optional(),
  role: z.enum(["user", "admin"]).optional(),
  banned: z.boolean().optional(),
  notes: z.string().max(2000).nullable().optional(),
  featureFlags: z.record(z.string(), z.boolean()).optional(),
  planOverrideUntil: z.string().datetime().nullable().optional(),
  resetMessagesUsed: z.boolean().optional(),
});
router.patch("/admin/users/:id", async (req, res): Promise<void> => {
  const parsed = PatchUserBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const id = req.params.id;
  const [target] = await db.select().from(usersTable).where(eq(usersTable.id, id));
  if (!target) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  // Prevent admin from removing their own admin role / banning self.
  if (target.id === req.appUser!.id) {
    if (parsed.data.role && parsed.data.role !== "admin") {
      res.status(400).json({ error: "Cannot demote yourself" });
      return;
    }
    if (parsed.data.banned === true) {
      res.status(400).json({ error: "Cannot ban yourself" });
      return;
    }
  }

  const update: Record<string, unknown> = {};
  if (parsed.data.plan !== undefined) update.plan = parsed.data.plan;
  if (parsed.data.role !== undefined) update.role = parsed.data.role;
  if (parsed.data.banned !== undefined) update.banned = parsed.data.banned;
  if (parsed.data.notes !== undefined) update.notes = parsed.data.notes;
  if (parsed.data.featureFlags !== undefined) update.featureFlags = parsed.data.featureFlags;
  if (parsed.data.planOverrideUntil !== undefined) {
    update.planOverrideUntil = parsed.data.planOverrideUntil
      ? new Date(parsed.data.planOverrideUntil)
      : null;
  }
  if (parsed.data.resetMessagesUsed) update.monthlyMessagesUsed = 0;

  if (!Object.keys(update).length) {
    res.json({ ok: true, user: target });
    return;
  }

  const [updated] = await db
    .update(usersTable)
    .set(update)
    .where(eq(usersTable.id, id))
    .returning();
  res.json({ ok: true, user: updated });
});

// -------------------------------------------------------------------------
// GET /admin/knowledge-bases — list KBs across all users
// -------------------------------------------------------------------------
router.get("/admin/knowledge-bases", async (req, res): Promise<void> => {
  const limit = Math.min(Number(req.query.limit ?? 100), 500);
  const offset = Math.max(Number(req.query.offset ?? 0), 0);
  const rows = await db
    .select({
      id: knowledgeBasesTable.id,
      name: knowledgeBasesTable.name,
      isPublic: knowledgeBasesTable.isPublic,
      publicId: knowledgeBasesTable.publicId,
      userId: knowledgeBasesTable.userId,
      createdAt: knowledgeBasesTable.createdAt,
      ownerEmail: usersTable.email,
      docCount: sql<number>`(select count(*)::int from ${documentsTable} where ${documentsTable.knowledgeBaseId} = ${knowledgeBasesTable.id})`,
    })
    .from(knowledgeBasesTable)
    .leftJoin(usersTable, eq(usersTable.id, knowledgeBasesTable.userId))
    .orderBy(desc(knowledgeBasesTable.createdAt))
    .limit(limit)
    .offset(offset);
  res.json({ items: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })) });
});

// -------------------------------------------------------------------------
// REDEMPTION CODES
// -------------------------------------------------------------------------
router.get("/admin/codes", async (_req, res): Promise<void> => {
  const rows = await db
    .select({
      id: redemptionCodesTable.id,
      code: redemptionCodesTable.code,
      plan: redemptionCodesTable.plan,
      durationDays: redemptionCodesTable.durationDays,
      maxUses: redemptionCodesTable.maxUses,
      usedCount: redemptionCodesTable.usedCount,
      note: redemptionCodesTable.note,
      expiresAt: redemptionCodesTable.expiresAt,
      createdAt: redemptionCodesTable.createdAt,
      createdBy: redemptionCodesTable.createdBy,
    })
    .from(redemptionCodesTable)
    .orderBy(desc(redemptionCodesTable.createdAt))
    .limit(500);
  res.json({
    items: rows.map((r) => ({
      ...r,
      expiresAt: r.expiresAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
    })),
  });
});

const CreateCodeBody = z.object({
  code: z
    .string()
    .min(4)
    .max(48)
    .regex(/^[A-Za-z0-9_-]+$/, "Code must be alphanumeric, dashes or underscores")
    .optional(),
  plan: z.enum(["free", "pro"]).default("pro"),
  durationDays: z.number().int().min(1).max(3650).default(30),
  maxUses: z.number().int().min(1).max(100000).default(1),
  note: z.string().max(500).optional(),
  expiresAt: z.string().datetime().nullable().optional(),
});
function generateCode(): string {
  // 12-char uppercase code, e.g. "F8K2-9XQR-MZ7L"
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no I/O/0/1
  const groups = [4, 4, 4];
  return groups
    .map((n) =>
      Array.from({ length: n }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join(""),
    )
    .join("-");
}

router.post("/admin/codes", async (req, res): Promise<void> => {
  const parsed = CreateCodeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const code = (parsed.data.code ?? generateCode()).toUpperCase();
  try {
    const [row] = await db
      .insert(redemptionCodesTable)
      .values({
        id: nanoid(),
        code,
        plan: parsed.data.plan,
        durationDays: parsed.data.durationDays,
        maxUses: parsed.data.maxUses,
        note: parsed.data.note,
        expiresAt: parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null,
        createdBy: req.appUser!.id,
      })
      .returning();
    res.status(201).json({
      ...row,
      expiresAt: row.expiresAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Insert failed";
    if (msg.includes("redemption_codes_code_uniq") || msg.toLowerCase().includes("duplicate")) {
      res.status(409).json({ error: "That code already exists. Try another." });
      return;
    }
    throw err;
  }
});

router.delete("/admin/codes/:id", async (req, res): Promise<void> => {
  await db.delete(redemptionCodesTable).where(eq(redemptionCodesTable.id, req.params.id));
  res.json({ ok: true });
});

const RedeemBody = z.object({ code: z.string().min(1).max(64) });

export default router;

// -------------------------------------------------------------------------
// Separate user-facing redeem router (mounted alongside, not under /admin)
// -------------------------------------------------------------------------
export const redeemRouter: IRouter = Router();

redeemRouter.post("/me/redeem-code", requireAuth, async (req, res): Promise<void> => {
  const parsed = RedeemBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const code = parsed.data.code.trim().toUpperCase();
  const [row] = await db
    .select()
    .from(redemptionCodesTable)
    .where(eq(redemptionCodesTable.code, code));

  if (!row) {
    res.status(404).json({ error: "Code not found" });
    return;
  }
  if (row.expiresAt && row.expiresAt.getTime() < Date.now()) {
    res.status(410).json({ error: "Code has expired" });
    return;
  }
  if (row.usedCount >= row.maxUses) {
    res.status(409).json({ error: "Code has reached its maximum uses" });
    return;
  }

  // Already redeemed by this user?
  const [already] = await db
    .select()
    .from(codeRedemptionsTable)
    .where(
      and(
        eq(codeRedemptionsTable.codeId, row.id),
        eq(codeRedemptionsTable.userId, req.appUser!.id),
      ),
    );
  if (already) {
    res.status(409).json({ error: "You've already redeemed this code" });
    return;
  }

  const overrideUntil = new Date(Date.now() + row.durationDays * 24 * 60 * 60 * 1000);

  // Atomic redemption inside a transaction:
  //  1) Guarded increment: only succeeds if usedCount < maxUses.
  //  2) Insert into code_redemptions; the (code_id, user_id) unique index
  //     means a concurrent duplicate from the same user fails here.
  //  3) Upgrade the user's plan / set override.
  try {
    await db.transaction(async (tx) => {
      const incremented = await tx
        .update(redemptionCodesTable)
        .set({ usedCount: sql`${redemptionCodesTable.usedCount} + 1` })
        .where(
          and(
            eq(redemptionCodesTable.id, row.id),
            sql`${redemptionCodesTable.usedCount} < ${redemptionCodesTable.maxUses}`,
          ),
        )
        .returning({ id: redemptionCodesTable.id });
      if (!incremented.length) {
        throw new Error("MAX_USES_REACHED");
      }
      await tx.insert(codeRedemptionsTable).values({
        id: nanoid(),
        codeId: row.id,
        userId: req.appUser!.id,
      });
      await tx
        .update(usersTable)
        .set({ plan: row.plan, planOverrideUntil: overrideUntil })
        .where(eq(usersTable.id, req.appUser!.id));
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "MAX_USES_REACHED") {
      res.status(409).json({ error: "Code has reached its maximum uses" });
      return;
    }
    if (
      msg.includes("code_redemptions_code_user_uniq") ||
      msg.toLowerCase().includes("duplicate")
    ) {
      res.status(409).json({ error: "You've already redeemed this code" });
      return;
    }
    throw err;
  }

  res.json({
    ok: true,
    plan: row.plan,
    durationDays: row.durationDays,
    activeUntil: overrideUntil.toISOString(),
  });
});
