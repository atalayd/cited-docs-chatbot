import { Router, type IRouter } from "express";
import { and, asc, desc, eq } from "drizzle-orm";
import {
  db,
  knowledgeBasesTable,
  chatMessagesTable,
  documentChunksTable,
  documentsTable,
} from "@workspace/db";
import { ListKnowledgeBaseMessagesParams } from "@workspace/api-zod";
import { requireAuth } from "../middlewares/auth";

const router: IRouter = Router();

router.get(
  "/knowledge-bases/:id/messages",
  requireAuth,
  async (req, res): Promise<void> => {
    const params = ListKnowledgeBaseMessagesParams.safeParse(req.params);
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
    const msgs = await db
      .select()
      .from(chatMessagesTable)
      .where(eq(chatMessagesTable.knowledgeBaseId, kb.id))
      .orderBy(desc(chatMessagesTable.createdAt))
      .limit(100);
    res.json(
      msgs.map((m) => ({
        id: m.id,
        knowledgeBaseId: m.knowledgeBaseId,
        sessionId: m.sessionId,
        role: m.role as "user" | "assistant",
        content: m.content,
        createdAt: m.createdAt.toISOString(),
        feedback: (m.feedback as "up" | "down" | null) ?? null,
        retrievalMaxScore: m.retrievalMaxScore ?? null,
      })),
    );
  },
);

/**
 * Owner-facing list of chat sessions (one row per visitor conversation).
 * Used by the redesigned Conversations tab to group messages by session
 * and surface low-confidence / down-voted threads quickly.
 *
 * Returns up to the 200 most recent sessions, each summarised as:
 *   sessionId, firstAt, lastAt, msgCount, hasDownvote, minScore
 */
router.get(
  "/knowledge-bases/:id/sessions",
  requireAuth,
  async (req, res): Promise<void> => {
    const params = ListKnowledgeBaseMessagesParams.safeParse(req.params);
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
    // Pull the last ~2k messages and aggregate in JS — for the volumes we
    // expect (a single owner's KB), this is simpler and faster than a
    // window-function SQL query, and avoids dialect quirks.
    const rows = await db
      .select()
      .from(chatMessagesTable)
      .where(eq(chatMessagesTable.knowledgeBaseId, kb.id))
      .orderBy(desc(chatMessagesTable.createdAt))
      .limit(2000);

    const map = new Map<
      string,
      {
        sessionId: string;
        firstAt: Date;
        lastAt: Date;
        msgCount: number;
        userMsgCount: number;
        hasDownvote: boolean;
        minScore: number | null;
        firstUserMessage: string | null;
      }
    >();
    for (const m of rows) {
      const sid = m.sessionId ?? "(no-session)";
      const cur = map.get(sid);
      if (!cur) {
        map.set(sid, {
          sessionId: sid,
          firstAt: m.createdAt,
          lastAt: m.createdAt,
          msgCount: 1,
          userMsgCount: m.role === "user" ? 1 : 0,
          hasDownvote: m.feedback === "down",
          minScore: m.retrievalMaxScore ?? null,
          firstUserMessage: m.role === "user" ? m.content.slice(0, 140) : null,
        });
      } else {
        cur.msgCount += 1;
        if (m.role === "user") {
          cur.userMsgCount += 1;
          // Rows arrive newest-first, so the *latest* user msg we see is the
          // earliest one in the session.
          if (!cur.firstUserMessage) cur.firstUserMessage = m.content.slice(0, 140);
          else cur.firstUserMessage = m.content.slice(0, 140);
        }
        if (m.createdAt < cur.firstAt) cur.firstAt = m.createdAt;
        if (m.createdAt > cur.lastAt) cur.lastAt = m.createdAt;
        if (m.feedback === "down") cur.hasDownvote = true;
        if (m.retrievalMaxScore != null) {
          cur.minScore =
            cur.minScore == null
              ? m.retrievalMaxScore
              : Math.min(cur.minScore, m.retrievalMaxScore);
        }
      }
    }
    const out = Array.from(map.values())
      .sort((a, b) => b.lastAt.getTime() - a.lastAt.getTime())
      .slice(0, 200)
      .map((s) => ({
        sessionId: s.sessionId,
        firstAt: s.firstAt.toISOString(),
        lastAt: s.lastAt.toISOString(),
        msgCount: s.msgCount,
        userMsgCount: s.userMsgCount,
        hasDownvote: s.hasDownvote,
        minScore: s.minScore,
        firstUserMessage: s.firstUserMessage,
      }));
    res.json(out);
  },
);

/**
 * Fetch the full thread for a single session. Used when the owner expands
 * a session card in the Conversations tab.
 */
router.get(
  "/knowledge-bases/:id/sessions/:sessionId/messages",
  requireAuth,
  async (req, res): Promise<void> => {
    const params = ListKnowledgeBaseMessagesParams.safeParse({ id: req.params.id });
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const sessionId = String(req.params.sessionId ?? "");
    if (!sessionId || sessionId.length > 128) {
      res.status(400).json({ error: "Invalid sessionId" });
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
    const msgs = await db
      .select()
      .from(chatMessagesTable)
      .where(
        and(
          eq(chatMessagesTable.knowledgeBaseId, kb.id),
          eq(chatMessagesTable.sessionId, sessionId),
        ),
      )
      .orderBy(asc(chatMessagesTable.createdAt))
      .limit(500);
    res.json(
      msgs.map((m) => ({
        id: m.id,
        role: m.role as "user" | "assistant",
        content: m.content,
        feedback: (m.feedback as "up" | "down" | null) ?? null,
        retrievalMaxScore: m.retrievalMaxScore ?? null,
        createdAt: m.createdAt.toISOString(),
      })),
    );
  },
);

/**
 * Read the full text of a single chunk by id. Used by the chat page when
 * a visitor clicks a source pill — we render the entire chunk in a modal
 * with its document title for context. Public, but constrained to
 * (a) chunks belonging to a KB that's currently public, and (b) one chunk
 * per request, so it can't be used to bulk-scrape internal docs.
 */
router.get(
  "/public/chunks/:chunkId",
  async (req, res): Promise<void> => {
    const chunkId = req.params.chunkId;
    if (!chunkId || chunkId.length > 64) {
      res.status(400).json({ error: "Invalid chunkId" });
      return;
    }
    const [row] = await db
      .select({
        chunkId: documentChunksTable.id,
        content: documentChunksTable.content,
        chunkIndex: documentChunksTable.chunkIndex,
        documentId: documentChunksTable.documentId,
        kbId: documentChunksTable.knowledgeBaseId,
        title: documentsTable.title,
        isPublic: knowledgeBasesTable.isPublic,
      })
      .from(documentChunksTable)
      .leftJoin(documentsTable, eq(documentsTable.id, documentChunksTable.documentId))
      .leftJoin(
        knowledgeBasesTable,
        eq(knowledgeBasesTable.id, documentChunksTable.knowledgeBaseId),
      )
      .where(eq(documentChunksTable.id, chunkId))
      .limit(1);
    if (!row || !row.isPublic) {
      res.status(404).json({ error: "Chunk not found" });
      return;
    }
    res.json({
      id: row.chunkId,
      content: row.content,
      chunkIndex: row.chunkIndex,
      documentId: row.documentId,
      title: row.title ?? "Untitled",
    });
  },
);

export default router;
