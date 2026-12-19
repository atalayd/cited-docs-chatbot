import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import {
  db,
  documentsTable,
  documentChunksTable,
} from "@workspace/db";
import { chunkText } from "./chunking";
import { embedTexts } from "./openai";
import { isMockMode } from "./env";
import type { Logger } from "pino";

export type DocumentStatus = "processing" | "ready" | "failed";

const MAX_CHUNKS_PER_DOC = 500;

// Demo embeddings are computed locally in a few milliseconds, too fast to
// see a document go from processing to ready. A short pause keeps that step
// visible, the same way demo answers are streamed a word at a time.
const DEMO_INGEST_PAUSE_MS = 1200;

/**
 * Run the heavy half of ingestion (chunk + embed + chunk insert + status
 * flip) for an existing document row. Designed to be `void`-fired from a
 * route handler so the upload request can return immediately. Any failure
 * is captured into `status='failed'` + `errorMessage` so the UI can show
 * a status pill and the rest of the KB stays usable.
 *
 * Pre-condition: a documents row already exists with `status='processing'`.
 * If `replaceExisting` is true, we wipe the doc's existing chunks first
 * (used by the URL re-crawl path).
 */
export async function runIngestion(args: {
  documentId: string;
  knowledgeBaseId: string;
  content: string;
  replaceExisting?: boolean;
  log: Logger;
}): Promise<void> {
  const { documentId, knowledgeBaseId, content, replaceExisting, log } = args;
  try {
    const chunks = chunkText(content);
    if (chunks.length === 0) {
      await markFailed(documentId, "Document has no usable text.");
      return;
    }
    if (chunks.length > MAX_CHUNKS_PER_DOC) {
      await markFailed(
        documentId,
        `Document too large (${chunks.length} chunks). Max ${MAX_CHUNKS_PER_DOC} chunks per document.`,
      );
      return;
    }

    let embeddings: number[][] = [];
    for (let i = 0; i < chunks.length; i += 96) {
      const slice = chunks.slice(i, i + 96);
      const part = await embedTexts(slice);
      embeddings.push(...part);
    }

    if (replaceExisting) {
      await db
        .delete(documentChunksTable)
        .where(eq(documentChunksTable.documentId, documentId));
    }

    await db.insert(documentChunksTable).values(
      chunks.map((c, i) => ({
        id: nanoid(),
        documentId,
        knowledgeBaseId,
        chunkIndex: i,
        content: c,
        embedding: embeddings[i],
      })),
    );

    if (isMockMode()) await new Promise((r) => setTimeout(r, DEMO_INGEST_PAUSE_MS));

    await db
      .update(documentsTable)
      .set({ status: "ready", errorMessage: null })
      .where(eq(documentsTable.id, documentId));
  } catch (err) {
    log.error({ err, documentId }, "Background ingestion failed");
    const message =
      err instanceof Error
        ? err.message.startsWith("Failed to compute embeddings")
          ? err.message
          : `Ingestion failed: ${err.message}`
        : "Ingestion failed.";
    await markFailed(documentId, message);
  }
}

async function markFailed(documentId: string, message: string): Promise<void> {
  try {
    await db
      .update(documentsTable)
      .set({ status: "failed", errorMessage: message.slice(0, 500) })
      .where(eq(documentsTable.id, documentId));
  } catch {
    // Best-effort; the row may have been deleted by the owner mid-ingest.
  }
}

/**
 * Recompute every stored chunk embedding with the current embedder. Called
 * after an OpenAI key is connected at runtime: chunks embedded by the
 * offline keyword embedder live in a different vector space, so without
 * this, questions embedded by OpenAI would match them at random. Each
 * document shows as processing until its chunks are done.
 */
export async function reembedAllDocuments(log: Logger): Promise<void> {
  const docs = await db
    .select({ id: documentsTable.id })
    .from(documentsTable)
    .where(eq(documentsTable.status, "ready"));
  for (const doc of docs) {
    await db
      .update(documentsTable)
      .set({ status: "processing" })
      .where(eq(documentsTable.id, doc.id));
    try {
      const chunks = await db
        .select({ id: documentChunksTable.id, content: documentChunksTable.content })
        .from(documentChunksTable)
        .where(eq(documentChunksTable.documentId, doc.id));
      for (let i = 0; i < chunks.length; i += 96) {
        const slice = chunks.slice(i, i + 96);
        const vectors = await embedTexts(slice.map((c) => c.content));
        for (let j = 0; j < slice.length; j++) {
          await db
            .update(documentChunksTable)
            .set({ embedding: vectors[j] })
            .where(eq(documentChunksTable.id, slice[j].id));
        }
      }
      await db
        .update(documentsTable)
        .set({ status: "ready" })
        .where(eq(documentsTable.id, doc.id));
    } catch (err) {
      log.error({ err, documentId: doc.id }, "Re-embedding failed");
      await markFailed(
        doc.id,
        err instanceof Error ? `Re-embedding failed: ${err.message}` : "Re-embedding failed.",
      );
    }
  }
}
