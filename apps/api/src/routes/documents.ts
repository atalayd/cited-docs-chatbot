import { Router, type IRouter, type Request, type Response } from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import multer from "multer";
import {
  db,
  knowledgeBasesTable,
  documentsTable,
  documentChunksTable,
} from "@workspace/db";
import {
  CreateDocumentBody,
  CreateDocumentParams,
  ListDocumentsParams,
  DeleteDocumentParams,
} from "@workspace/api-zod";
import { z } from "zod";
import { requireAuth } from "../middlewares/auth";
import { quotasFor } from "../lib/quotas";
import { extractPdfText, MAX_PDF_BYTES } from "../lib/pdf";
import { ingestUrl } from "../lib/urlIngest";
import { runIngestion } from "../lib/ingestion";

const router: IRouter = Router();

async function ownKb(userId: string, kbId: string) {
  const [kb] = await db
    .select()
    .from(knowledgeBasesTable)
    .where(
      and(eq(knowledgeBasesTable.id, kbId), eq(knowledgeBasesTable.userId, userId)),
    );
  return kb;
}

/**
 * Create the document row in `processing` state, kick off the heavy
 * chunk+embed pipeline in the background, and respond with 202 + the
 * document row right away. The client polls `GET /documents` (or refetches
 * via react-query interval) to see the status flip to `ready` / `failed`.
 *
 * For the URL re-crawl path we set `replaceDocumentId`: we update the
 * existing row in place (preserving its id), flip status back to
 * `processing`, then run the same background pipeline with chunk replace.
 */
async function startIngestion(args: {
  req: Request;
  res: Response;
  kbId: string;
  title: string;
  content: string;
  sourceUrl?: string | null;
  replaceDocumentId?: string;
}): Promise<void> {
  const { req, res, kbId, title, content, sourceUrl, replaceDocumentId } = args;

  if (!content.trim()) {
    res.status(400).json({ error: "Document has no usable text" });
    return;
  }

  if (!replaceDocumentId) {
    const q = quotasFor(req.appUser!.plan);
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(documentsTable)
      .where(eq(documentsTable.knowledgeBaseId, kbId));
    if ((count ?? 0) >= q.documentsPerKb) {
      res.status(402).json({
        error: `Plan limit reached: ${q.documentsPerKb} documents per knowledge base. Upgrade to Pro for more.`,
      });
      return;
    }
  }

  let doc;
  if (replaceDocumentId) {
    [doc] = await db
      .update(documentsTable)
      .set({
        title,
        charCount: content.length,
        status: "processing",
        errorMessage: null,
        ...(sourceUrl !== undefined ? { sourceUrl } : {}),
      })
      .where(eq(documentsTable.id, replaceDocumentId))
      .returning();
  } else {
    const docId = nanoid();
    [doc] = await db
      .insert(documentsTable)
      .values({
        id: docId,
        knowledgeBaseId: kbId,
        title,
        charCount: content.length,
        sourceUrl: sourceUrl ?? null,
        status: "processing",
      })
      .returning();
  }

  // Fire-and-forget. `runIngestion` catches its own errors and writes them
  // back as `status='failed'` + `errorMessage`, so an unhandled rejection
  // here would be a programmer bug.
  void runIngestion({
    documentId: doc!.id,
    knowledgeBaseId: kbId,
    content,
    replaceExisting: Boolean(replaceDocumentId),
    log: req.log,
  });

  res.status(replaceDocumentId ? 200 : 202).json({
    id: doc!.id,
    knowledgeBaseId: doc!.knowledgeBaseId,
    title: doc!.title,
    charCount: doc!.charCount,
    chunkCount: 0,
    sourceUrl: doc!.sourceUrl,
    status: doc!.status,
    errorMessage: doc!.errorMessage,
    createdAt: doc!.createdAt.toISOString(),
  });
}

router.get(
  "/knowledge-bases/:id/documents",
  requireAuth,
  async (req, res): Promise<void> => {
    const params = ListDocumentsParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const kb = await ownKb(req.appUser!.id, params.data.id);
    if (!kb) {
      res.status(404).json({ error: "Knowledge base not found" });
      return;
    }
    const docs = await db
      .select()
      .from(documentsTable)
      .where(eq(documentsTable.knowledgeBaseId, kb.id))
      .orderBy(desc(documentsTable.createdAt));

    const counts = await db
      .select({
        documentId: documentChunksTable.documentId,
        count: sql<number>`count(*)::int`,
      })
      .from(documentChunksTable)
      .where(eq(documentChunksTable.knowledgeBaseId, kb.id))
      .groupBy(documentChunksTable.documentId);
    const cmap = new Map(counts.map((c) => [c.documentId, c.count]));

    res.json(
      docs.map((d) => ({
        id: d.id,
        knowledgeBaseId: d.knowledgeBaseId,
        title: d.title,
        charCount: d.charCount,
        chunkCount: cmap.get(d.id) ?? 0,
        createdAt: d.createdAt.toISOString(),
        sourceUrl: d.sourceUrl,
        status: d.status,
        errorMessage: d.errorMessage,
      })),
    );
  },
);

router.post(
  "/knowledge-bases/:id/documents",
  requireAuth,
  async (req, res): Promise<void> => {
    const params = CreateDocumentParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const parsed = CreateDocumentBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }

    // Note: when OPENAI_API_KEY is missing, embedTexts() returns deterministic
    // stub vectors so document ingestion still works end-to-end in mock mode.
    const kb = await ownKb(req.appUser!.id, params.data.id);
    if (!kb) {
      res.status(404).json({ error: "Knowledge base not found" });
      return;
    }

    await startIngestion({
      req,
      res,
      kbId: kb.id,
      title: parsed.data.title,
      content: parsed.data.content,
    });
  },
);

// -----------------------------------------------------------------------------
// File upload (.txt or .pdf, multipart). Bypasses orval codegen — frontend
// posts FormData directly to this endpoint. Body validation happens via
// multer (file presence, size, mimetype).
// -----------------------------------------------------------------------------

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PDF_BYTES }, // PDFs are the largest accepted type
});

router.post(
  "/knowledge-bases/:id/documents/upload",
  requireAuth,
  upload.single("file"),
  async (req, res): Promise<void> => {
    const params = CreateDocumentParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const kb = await ownKb(req.appUser!.id, params.data.id);
    if (!kb) {
      res.status(404).json({ error: "Knowledge base not found" });
      return;
    }

    const file = req.file;
    if (!file) {
      res.status(400).json({ error: "No file uploaded. Use field name 'file'." });
      return;
    }

    const lowerName = (file.originalname || "").toLowerCase();
    const isPdf = lowerName.endsWith(".pdf") || file.mimetype === "application/pdf";
    const isTxt =
      lowerName.endsWith(".txt") ||
      file.mimetype === "text/plain" ||
      file.mimetype === "text/markdown";

    let content: string;
    let title = (file.originalname || "Untitled").replace(/\.(pdf|txt|md)$/i, "");

    try {
      if (isPdf) {
        content = await extractPdfText(file.buffer);
        if (!content.trim()) {
          res.status(400).json({ error: "Could not extract any text from this PDF (it may be a scanned image)." });
          return;
        }
      } else if (isTxt) {
        content = file.buffer.toString("utf8");
      } else {
        res.status(400).json({ error: "Unsupported file type. Upload .txt or .pdf only." });
        return;
      }
    } catch (err) {
      req.log.warn({ err, name: file.originalname }, "File parsing failed");
      const message = err instanceof Error ? err.message : "Failed to parse file.";
      res.status(400).json({ error: message });
      return;
    }

    await startIngestion({ req, res, kbId: kb.id, title, content });
  },
);

// Multer file-size errors surface as a generic Error; map to 413.
router.use(
  (err: unknown, _req: Request, res: Response, next: (err?: unknown) => void) => {
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        res.status(413).json({ error: `File too large. Max ${MAX_PDF_BYTES / 1024 / 1024} MB.` });
        return;
      }
      res.status(400).json({ error: err.message });
      return;
    }
    next(err);
  },
);

// -----------------------------------------------------------------------------
// URL crawl. Single-page fetch + text extraction.
// -----------------------------------------------------------------------------

const FromUrlBody = z.object({
  url: z.string().min(1).max(2048),
  title: z.string().min(1).max(200).optional(),
});

router.post(
  "/knowledge-bases/:id/documents/from-url",
  requireAuth,
  async (req, res): Promise<void> => {
    const params = CreateDocumentParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const parsed = FromUrlBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const kb = await ownKb(req.appUser!.id, params.data.id);
    if (!kb) {
      res.status(404).json({ error: "Knowledge base not found" });
      return;
    }

    let crawled;
    try {
      crawled = await ingestUrl(parsed.data.url);
    } catch (err) {
      req.log.warn({ err, url: parsed.data.url }, "URL ingest failed");
      const message = err instanceof Error ? err.message : "Failed to fetch URL.";
      res.status(400).json({ error: message });
      return;
    }

    const title = (parsed.data.title || crawled.title).slice(0, 200);
    await startIngestion({
      req,
      res,
      kbId: kb.id,
      title,
      content: crawled.text,
      sourceUrl: parsed.data.url,
    });
  },
);

/**
 * Re-crawl a URL document in-place. Replaces chunks, keeps the doc id, and
 * skips the per-KB document quota (no net new document). Only valid for
 * documents that were created via the URL ingest path (sourceUrl is set).
 */
router.post(
  "/knowledge-bases/:id/documents/:documentId/reingest",
  requireAuth,
  async (req, res): Promise<void> => {
    const params = DeleteDocumentParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const kb = await ownKb(req.appUser!.id, params.data.id);
    if (!kb) {
      res.status(404).json({ error: "Knowledge base not found" });
      return;
    }
    const [doc] = await db
      .select()
      .from(documentsTable)
      .where(
        and(
          eq(documentsTable.id, params.data.documentId),
          eq(documentsTable.knowledgeBaseId, kb.id),
        ),
      );
    if (!doc) {
      res.status(404).json({ error: "Document not found" });
      return;
    }
    if (!doc.sourceUrl) {
      res.status(400).json({
        error: "This document was not crawled from a URL. Re-crawl is only available for URL-sourced documents.",
      });
      return;
    }

    let crawled;
    try {
      crawled = await ingestUrl(doc.sourceUrl);
    } catch (err) {
      req.log.warn({ err, url: doc.sourceUrl }, "URL re-ingest failed");
      const message = err instanceof Error ? err.message : "Failed to re-fetch URL.";
      res.status(400).json({ error: message });
      return;
    }

    await startIngestion({
      req,
      res,
      kbId: kb.id,
      title: doc.title, // keep the existing owner-set title
      content: crawled.text,
      sourceUrl: doc.sourceUrl,
      replaceDocumentId: doc.id,
    });
  },
);

/**
 * Owner-only: full reconstructed text of a document (joins all chunks in
 * chunkIndex order). Used by the "View raw text" dialog so owners can audit
 * what the bot is actually reading.
 */
router.get(
  "/knowledge-bases/:id/documents/:documentId/text",
  requireAuth,
  async (req, res): Promise<void> => {
    const params = DeleteDocumentParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const kb = await ownKb(req.appUser!.id, params.data.id);
    if (!kb) {
      res.status(404).json({ error: "Knowledge base not found" });
      return;
    }
    const [doc] = await db
      .select()
      .from(documentsTable)
      .where(
        and(
          eq(documentsTable.id, params.data.documentId),
          eq(documentsTable.knowledgeBaseId, kb.id),
        ),
      );
    if (!doc) {
      res.status(404).json({ error: "Document not found" });
      return;
    }
    const chunks = await db
      .select({
        chunkIndex: documentChunksTable.chunkIndex,
        content: documentChunksTable.content,
      })
      .from(documentChunksTable)
      .where(eq(documentChunksTable.documentId, doc.id))
      .orderBy(documentChunksTable.chunkIndex);
    res.json({
      id: doc.id,
      title: doc.title,
      sourceUrl: doc.sourceUrl,
      text: chunks.map((c) => c.content).join("\n\n"),
      chunkCount: chunks.length,
    });
  },
);

router.delete(
  "/knowledge-bases/:id/documents/:documentId",
  requireAuth,
  async (req, res): Promise<void> => {
    const params = DeleteDocumentParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const kb = await ownKb(req.appUser!.id, params.data.id);
    if (!kb) {
      res.status(404).json({ error: "Knowledge base not found" });
      return;
    }
    const [doc] = await db
      .delete(documentsTable)
      .where(
        and(
          eq(documentsTable.id, params.data.documentId),
          eq(documentsTable.knowledgeBaseId, kb.id),
        ),
      )
      .returning();
    if (!doc) {
      res.status(404).json({ error: "Document not found" });
      return;
    }
    await db
      .delete(documentChunksTable)
      .where(eq(documentChunksTable.documentId, doc.id));
    res.sendStatus(204);
  },
);

export default router;
