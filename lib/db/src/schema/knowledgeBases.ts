import { pgTable, text, timestamp, boolean, index, jsonb } from "drizzle-orm/pg-core";

export const knowledgeBasesTable = pgTable(
  "knowledge_bases",
  {
    id: text("id").primaryKey(),
    publicId: text("public_id").notNull().unique(),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    systemPrompt: text("system_prompt").notNull().default(""),
    welcomeMessage: text("welcome_message").notNull().default(""),
    accentColor: text("accent_color").notNull().default("#7c3aed"),
    isPublic: boolean("is_public").notNull().default(true),
    /**
     * Up to 4 owner-configured prompts shown as clickable chips above the
     * empty chat input. Lets visitors start a conversation without having
     * to think of a question. Stored as a string[] in jsonb (driver returns
     * `unknown` if the column was never set, so always coerce on read).
     */
    starterQuestions: jsonb("starter_questions")
      .$type<string[]>()
      .notNull()
      .default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    userIdx: index("kb_user_idx").on(t.userId),
  }),
);

export type KnowledgeBase = typeof knowledgeBasesTable.$inferSelect;
export type InsertKnowledgeBase = typeof knowledgeBasesTable.$inferInsert;
