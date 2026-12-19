import { sql } from "drizzle-orm";
import { db, type StoredSource } from "@workspace/db";
import { embedQuery } from "./openai";

export interface RetrievedChunk {
  id: string;
  documentId: string;
  title: string;
  content: string;
  score: number;
}

const PREVIEW_CHARS = 220;

/** The start of a passage, cut at a word and marked with an ellipsis when shortened. */
export function previewOf(content: string, max = PREVIEW_CHARS): string {
  const text = content.trim().replace(/\s+/g, " ");
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  // A single very long token (a URL, say) has no space to stop at.
  const head = lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut;
  return `${head.replace(/[\s,;:]+$/, "")}…`;
}

/** What the chat shows (and stores) for each passage behind an answer. */
export function toSources(retrieved: RetrievedChunk[]): StoredSource[] {
  return retrieved.map((r) => ({
    documentId: r.documentId,
    chunkId: r.id,
    title: r.title,
    snippet: previewOf(r.content),
    score: Math.round(Number(r.score) * 1000) / 1000,
  }));
}

/**
 * The documents an answer cites: the ones its [n] markers point to, where n
 * is the passage's position in the source list. Passages that were retrieved
 * but never cited (most of them on a refused question) don't count. Same
 * pattern as the chat UI, so a counted citation is one the reader can click.
 */
export function citedDocumentIds(
  reply: string,
  sources: ReadonlyArray<{ documentId: string }>,
): string[] {
  const ids = new Set<string>();
  for (const [, digits] of reply.matchAll(/\[(\d{1,2})\](?!\()/g)) {
    const source = sources[Number(digits) - 1];
    if (source) ids.add(source.documentId);
  }
  return [...ids];
}

export async function retrieveChunks(
  knowledgeBaseId: string,
  query: string,
  limit = 5,
): Promise<RetrievedChunk[]> {
  const queryVec = await embedQuery(query);
  const literal = `[${queryVec.join(",")}]`;

  // Filter by parent doc status='ready' so chunks belonging to docs that are
  // still being chunked/embedded in the background (or that failed) are
  // excluded — the rest of the KB stays usable while a big upload finishes.
  const rows = await db.execute(sql`
    SELECT c.id, c.document_id AS "documentId", d.title AS title, c.content,
           1 - (c.embedding <=> ${literal}::vector) AS score
    FROM document_chunks c
    JOIN documents d ON d.id = c.document_id
    WHERE c.knowledge_base_id = ${knowledgeBaseId}
      AND d.status = 'ready'
    ORDER BY c.embedding <=> ${literal}::vector
    LIMIT ${limit}
  `);
  // drizzle node-postgres returns { rows: any[] }
  const list: RetrievedChunk[] = (rows as unknown as { rows: RetrievedChunk[] }).rows ?? (rows as unknown as RetrievedChunk[]);
  return Array.isArray(list) ? list : [];
}
