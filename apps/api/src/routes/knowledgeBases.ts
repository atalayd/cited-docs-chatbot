import { Router, type IRouter } from "express";
import { and, desc, eq, sql, inArray } from "drizzle-orm";
import { nanoid } from "nanoid";
import {
  db,
  knowledgeBasesTable,
  documentsTable,
  documentChunksTable,
  chatMessagesTable,
} from "@workspace/db";
import {
  CreateKnowledgeBaseBody,
  UpdateKnowledgeBaseBody,
  GetKnowledgeBaseParams,
  UpdateKnowledgeBaseParams,
  DeleteKnowledgeBaseParams,
} from "@workspace/api-zod";
import { requireAuth } from "../middlewares/auth";
import { quotasFor } from "../lib/quotas";

const router: IRouter = Router();

// Same text the create form starts with, so a cleared field and an
// untouched one end up the same in Settings.
const DEFAULT_SYSTEM_PROMPT =
  "Answer questions using only the documents in this knowledge base. Keep answers short. If the documents don't cover the question, say so.";
const DEFAULT_WELCOME = "Hi. Ask me anything about the documents in this knowledge base.";

async function decorateKbs(kbs: Array<typeof knowledgeBasesTable.$inferSelect>) {
  if (kbs.length === 0) return [];
  const kbIds = kbs.map((k) => k.id);

  const docCounts = await db
    .select({
      kbId: documentsTable.knowledgeBaseId,
      count: sql<number>`count(*)::int`,
    })
    .from(documentsTable)
    .where(inArray(documentsTable.knowledgeBaseId, kbIds))
    .groupBy(documentsTable.knowledgeBaseId);

  const chunkCounts = await db
    .select({
      kbId: documentChunksTable.knowledgeBaseId,
      count: sql<number>`count(*)::int`,
    })
    .from(documentChunksTable)
    .where(inArray(documentChunksTable.knowledgeBaseId, kbIds))
    .groupBy(documentChunksTable.knowledgeBaseId);

  const msgCounts = await db
    .select({
      kbId: chatMessagesTable.knowledgeBaseId,
      count: sql<number>`count(*)::int`,
      conversations: sql<number>`count(distinct ${chatMessagesTable.sessionId})::int`,
    })
    .from(chatMessagesTable)
    .where(inArray(chatMessagesTable.knowledgeBaseId, kbIds))
    .groupBy(chatMessagesTable.knowledgeBaseId);

  const docMap = new Map(docCounts.map((c) => [c.kbId, c.count]));
  const chunkMap = new Map(chunkCounts.map((c) => [c.kbId, c.count]));
  const msgMap = new Map(msgCounts.map((c) => [c.kbId, c.count]));
  const conversationMap = new Map(msgCounts.map((c) => [c.kbId, c.conversations]));

  return kbs.map((kb) => ({
    id: kb.id,
    publicId: kb.publicId,
    name: kb.name,
    description: kb.description,
    systemPrompt: kb.systemPrompt,
    welcomeMessage: kb.welcomeMessage,
    accentColor: kb.accentColor,
    isPublic: kb.isPublic,
    documentCount: docMap.get(kb.id) ?? 0,
    chunkCount: chunkMap.get(kb.id) ?? 0,
    messageCount: msgMap.get(kb.id) ?? 0,
    conversationCount: conversationMap.get(kb.id) ?? 0,
    starterQuestions: Array.isArray(kb.starterQuestions) ? kb.starterQuestions : [],
    createdAt: kb.createdAt.toISOString(),
    updatedAt: kb.updatedAt.toISOString(),
  }));
}

router.get("/knowledge-bases", requireAuth, async (req, res): Promise<void> => {
  const kbs = await db
    .select()
    .from(knowledgeBasesTable)
    .where(eq(knowledgeBasesTable.userId, req.appUser!.id))
    .orderBy(desc(knowledgeBasesTable.updatedAt));
  res.json(await decorateKbs(kbs));
});

router.post("/knowledge-bases", requireAuth, async (req, res): Promise<void> => {
  const parsed = CreateKnowledgeBaseBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const user = req.appUser!;
  const q = quotasFor(user.plan);
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(knowledgeBasesTable)
    .where(eq(knowledgeBasesTable.userId, user.id));
  if ((count ?? 0) >= q.knowledgeBases) {
    res.status(402).json({
      error: `Plan limit reached: ${q.knowledgeBases} knowledge bases. Upgrade to Pro for more.`,
    });
    return;
  }

  const [kb] = await db
    .insert(knowledgeBasesTable)
    .values({
      id: nanoid(),
      publicId: nanoid(12),
      userId: user.id,
      name: parsed.data.name,
      description: parsed.data.description ?? "",
      systemPrompt: parsed.data.systemPrompt || DEFAULT_SYSTEM_PROMPT,
      welcomeMessage: parsed.data.welcomeMessage || DEFAULT_WELCOME,
      accentColor: parsed.data.accentColor || "#7c3aed",
    })
    .returning();

  const [decorated] = await decorateKbs([kb]);
  res.status(201).json(decorated);
});

router.get("/knowledge-bases/:id", requireAuth, async (req, res): Promise<void> => {
  const params = GetKnowledgeBaseParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [kb] = await db
    .select()
    .from(knowledgeBasesTable)
    .where(
      and(
        eq(knowledgeBasesTable.id, params.data.id),
        eq(knowledgeBasesTable.userId, req.appUser!.id),
      ),
    );
  if (!kb) {
    res.status(404).json({ error: "Knowledge base not found" });
    return;
  }
  const [decorated] = await decorateKbs([kb]);
  res.json(decorated);
});

router.patch("/knowledge-bases/:id", requireAuth, async (req, res): Promise<void> => {
  const params = UpdateKnowledgeBaseParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const parsed = UpdateKnowledgeBaseBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [kb] = await db
    .update(knowledgeBasesTable)
    .set(parsed.data)
    .where(
      and(
        eq(knowledgeBasesTable.id, params.data.id),
        eq(knowledgeBasesTable.userId, req.appUser!.id),
      ),
    )
    .returning();
  if (!kb) {
    res.status(404).json({ error: "Knowledge base not found" });
    return;
  }
  const [decorated] = await decorateKbs([kb]);
  res.json(decorated);
});

/**
 * Duplicate a KB: clone settings, all documents, and all chunks (including
 * the embedding vectors — no need to re-embed). Chat history is NOT cloned;
 * the new bot starts fresh. Honors the per-user KB quota.
 */
router.post(
  "/knowledge-bases/:id/duplicate",
  requireAuth,
  async (req, res): Promise<void> => {
    const params = GetKnowledgeBaseParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const user = req.appUser!;
    const [src] = await db
      .select()
      .from(knowledgeBasesTable)
      .where(
        and(
          eq(knowledgeBasesTable.id, params.data.id),
          eq(knowledgeBasesTable.userId, user.id),
        ),
      );
    if (!src) {
      res.status(404).json({ error: "Knowledge base not found" });
      return;
    }
    const q = quotasFor(user.plan);
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(knowledgeBasesTable)
      .where(eq(knowledgeBasesTable.userId, user.id));
    if ((count ?? 0) >= q.knowledgeBases) {
      res.status(402).json({
        error: `Plan limit reached: ${q.knowledgeBases} knowledge bases. Upgrade to Pro for more.`,
      });
      return;
    }

    const newKbId = nanoid();
    const [dst] = await db
      .insert(knowledgeBasesTable)
      .values({
        id: newKbId,
        publicId: nanoid(12),
        userId: user.id,
        name: `${src.name} (copy)`.slice(0, 80),
        description: src.description,
        systemPrompt: src.systemPrompt,
        welcomeMessage: src.welcomeMessage,
        accentColor: src.accentColor,
        starterQuestions: src.starterQuestions ?? [],
        isPublic: false, // safer default — owner toggles after reviewing
      })
      .returning();

    // Clone documents (one-pass insert with the new kbId; remember old→new
    // doc id mapping so we can re-point chunks).
    const srcDocs = await db
      .select()
      .from(documentsTable)
      .where(eq(documentsTable.knowledgeBaseId, src.id));
    const idMap = new Map<string, string>();
    if (srcDocs.length > 0) {
      const newDocs = srcDocs.map((d) => {
        const newId = nanoid();
        idMap.set(d.id, newId);
        return {
          id: newId,
          knowledgeBaseId: newKbId,
          title: d.title,
          charCount: d.charCount,
        };
      });
      await db.insert(documentsTable).values(newDocs);

      // Clone chunks in batches of 200 to keep insert payloads bounded.
      const srcChunks = await db
        .select()
        .from(documentChunksTable)
        .where(eq(documentChunksTable.knowledgeBaseId, src.id));
      const newChunks = srcChunks.map((c) => ({
        id: nanoid(),
        documentId: idMap.get(c.documentId) ?? c.documentId,
        knowledgeBaseId: newKbId,
        chunkIndex: c.chunkIndex,
        content: c.content,
        embedding: c.embedding,
      }));
      for (let i = 0; i < newChunks.length; i += 200) {
        await db.insert(documentChunksTable).values(newChunks.slice(i, i + 200));
      }
    }

    const [decorated] = await decorateKbs([dst]);
    res.status(201).json(decorated);
  },
);

router.delete("/knowledge-bases/:id", requireAuth, async (req, res): Promise<void> => {
  const params = DeleteKnowledgeBaseParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [kb] = await db
    .delete(knowledgeBasesTable)
    .where(
      and(
        eq(knowledgeBasesTable.id, params.data.id),
        eq(knowledgeBasesTable.userId, req.appUser!.id),
      ),
    )
    .returning();
  if (!kb) {
    res.status(404).json({ error: "Knowledge base not found" });
    return;
  }
  await db.delete(documentChunksTable).where(eq(documentChunksTable.knowledgeBaseId, kb.id));
  await db.delete(documentsTable).where(eq(documentsTable.knowledgeBaseId, kb.id));
  await db.delete(chatMessagesTable).where(eq(chatMessagesTable.knowledgeBaseId, kb.id));
  res.sendStatus(204);
});

export default router;
