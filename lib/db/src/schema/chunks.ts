import { pgTable, text, timestamp, integer, index } from "drizzle-orm/pg-core";
import { customType } from "drizzle-orm/pg-core";

// pgvector type for 1536-dim OpenAI embeddings (text-embedding-3-small)
export const vector1536 = customType<{ data: number[]; driverData: string }>({
  dataType() {
    return "vector(1536)";
  },
  toDriver(value: number[]): string {
    return `[${value.join(",")}]`;
  },
  fromDriver(value: string): number[] {
    return value
      .replace(/^\[|\]$/g, "")
      .split(",")
      .map(Number);
  },
});

export const documentChunksTable = pgTable(
  "document_chunks",
  {
    id: text("id").primaryKey(),
    documentId: text("document_id").notNull(),
    knowledgeBaseId: text("knowledge_base_id").notNull(),
    chunkIndex: integer("chunk_index").notNull(),
    content: text("content").notNull(),
    embedding: vector1536("embedding").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    docIdx: index("chunk_doc_idx").on(t.documentId),
    kbIdx: index("chunk_kb_idx").on(t.knowledgeBaseId),
  }),
);

export type DocumentChunk = typeof documentChunksTable.$inferSelect;
export type InsertDocumentChunk = typeof documentChunksTable.$inferInsert;
