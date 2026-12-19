import { pgTable, text, timestamp, index, real, jsonb } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/**
 * One row per chat turn. Both user questions and bot answers are stored here.
 *
 * Bot answers (role = 'assistant') optionally carry retrieval-quality metadata
 * and reader feedback so the owner can see, in the Analytics tab, which
 * questions the bot is failing on:
 *
 *   - feedback            : reader-supplied 'up' | 'down' (assistant rows only)
 *   - retrievalMaxScore   : the highest cosine-similarity score among the
 *                           chunks retrieved when answering this question.
 *                           Below ~0.5 means the bot was probably guessing.
 *   - retrievalDocIds     : the documents the answer cites with [n] markers,
 *                           used for "top cited sources" in analytics. A
 *                           refused answer cites none.
 *   - retrievalSources    : the passages shown under the answer, so a
 *                           restored conversation keeps its citations.
 */
export type StoredSource = {
  documentId: string;
  chunkId: string;
  title: string;
  snippet: string;
  score: number;
};

export const chatMessagesTable = pgTable(
  "chat_messages",
  {
    id: text("id").primaryKey(),
    knowledgeBaseId: text("knowledge_base_id").notNull(),
    sessionId: text("session_id"),
    role: text("role").notNull(), // user | assistant
    content: text("content").notNull(),
    feedback: text("feedback"), // up | down | null
    retrievalMaxScore: real("retrieval_max_score"),
    retrievalDocIds: jsonb("retrieval_doc_ids").$type<string[]>(),
    retrievalSources: jsonb("retrieval_sources").$type<StoredSource[]>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    kbIdx: index("msg_kb_idx").on(t.knowledgeBaseId),
    sessionIdx: index("msg_session_idx").on(t.sessionId),
    feedbackIdx: index("msg_feedback_idx").on(t.feedback),
    // Covers the most common analytics filter: messages for a KB filtered by
    // role and ordered/bounded by created_at (daily volume, last-7-days
    // questions, flagged-answer scan).
    kbRoleCreatedIdx: index("msg_kb_role_created_idx").on(
      t.knowledgeBaseId,
      t.role,
      t.createdAt,
    ),
    // Narrow partial index for the "needs a better answer" scan — only the
    // assistant rows that are actually candidates (low-confidence). Tiny on
    // disk vs. the full table and keeps the flagged-answer query fast even
    // once a KB has tens of thousands of conversations.
    lowConfidenceAssistantIdx: index("msg_low_confidence_assistant_idx")
      .on(t.knowledgeBaseId, t.createdAt)
      .where(sql`role = 'assistant' AND retrieval_max_score < 0.5`),
  }),
);

export type ChatMessage = typeof chatMessagesTable.$inferSelect;
export type InsertChatMessage = typeof chatMessagesTable.$inferInsert;
