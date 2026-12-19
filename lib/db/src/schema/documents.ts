import { pgTable, text, timestamp, integer, index } from "drizzle-orm/pg-core";

export const documentsTable = pgTable(
  "documents",
  {
    id: text("id").primaryKey(),
    knowledgeBaseId: text("knowledge_base_id").notNull(),
    title: text("title").notNull(),
    charCount: integer("char_count").notNull().default(0),
    /**
     * Set only for URL-crawled docs. Lets the owner press "Re-crawl" to
     * refresh the content without remembering the original URL.
     */
    sourceUrl: text("source_url"),
    /**
     * Lifecycle for background ingestion. New uploads start in `processing`
     * (chunking + embedding happens off the request thread); the worker flips
     * to `ready` on success or `failed` on error. Retrieval skips chunks
     * whose parent doc isn't `ready`, so the rest of the KB stays usable
     * while a big upload finishes.
     */
    status: text("status").notNull().default("ready"),
    /** Human-readable error when status === 'failed'. */
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    kbIdx: index("doc_kb_idx").on(t.knowledgeBaseId),
  }),
);

export type Document = typeof documentsTable.$inferSelect;
export type InsertDocument = typeof documentsTable.$inferInsert;
