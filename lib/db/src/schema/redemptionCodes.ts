import { pgTable, text, timestamp, integer, uniqueIndex } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

export const redemptionCodesTable = pgTable(
  "redemption_codes",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull(),
    plan: text("plan").notNull().default("pro"),
    durationDays: integer("duration_days").notNull().default(30),
    maxUses: integer("max_uses").notNull().default(1),
    usedCount: integer("used_count").notNull().default(0),
    note: text("note"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdBy: text("created_by")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    codeUniqIdx: uniqueIndex("redemption_codes_code_uniq").on(t.code),
  }),
);

export const codeRedemptionsTable = pgTable(
  "code_redemptions",
  {
    id: text("id").primaryKey(),
    codeId: text("code_id")
      .notNull()
      .references(() => redemptionCodesTable.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    redeemedAt: timestamp("redeemed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    codeUserUniqIdx: uniqueIndex("code_redemptions_code_user_uniq").on(t.codeId, t.userId),
  }),
);

export type RedemptionCode = typeof redemptionCodesTable.$inferSelect;
export type CodeRedemption = typeof codeRedemptionsTable.$inferSelect;
