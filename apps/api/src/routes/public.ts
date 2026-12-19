import { Router, type IRouter } from "express";
import { and, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import {
  db,
  knowledgeBasesTable,
  chatMessagesTable,
  usersTable,
} from "@workspace/db";
import {
  GetPublicBotParams,
  ChatWithPublicBotParams,
  ChatWithPublicBotBody,
} from "@workspace/api-zod";
import {
  getOpenAIClient,
  CHAT_MODEL,
  contextInstruction,
  lowConfidenceThreshold,
  mockChatReply,
  type ChatStreamEvent,
} from "../lib/openai";
import { isMockMode } from "../lib/env";
import { citedDocumentIds, retrieveChunks, toSources } from "../lib/retrieval";
import { resetMonthlyCounterIfNeeded, tryConsumeMessageQuota } from "../lib/quotas";
import { honeypotGuard, rateLimit } from "../middlewares/rateLimit";

const router: IRouter = Router();

// Anonymous chat is gated by per-IP caps so a single scraper can't drain a
// bot owner's monthly message quota. 30/hour is generous for real readers
// (a question every two minutes) but cheap for us to enforce in-memory.
const chatAbuseGuards = [
  honeypotGuard({ publicIdParam: "publicId" }),
  rateLimit({
    bucket: "public-chat",
    limit: 30,
    windowMs: 60 * 60 * 1000,
    publicIdParam: "publicId",
    message:
      "You're sending messages too quickly. Please wait a few minutes before trying again.",
  }),
];

router.get("/public/bots/:publicId", async (req, res): Promise<void> => {
  const params = GetPublicBotParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [kb] = await db
    .select()
    .from(knowledgeBasesTable)
    .where(eq(knowledgeBasesTable.publicId, params.data.publicId));
  if (!kb || !kb.isPublic) {
    res.status(404).json({ error: "Bot not found" });
    return;
  }
  res.json({
    publicId: kb.publicId,
    name: kb.name,
    description: kb.description,
    welcomeMessage: kb.welcomeMessage,
    accentColor: kb.accentColor,
    starterQuestions: Array.isArray(kb.starterQuestions) ? kb.starterQuestions : [],
  });
});

/**
 * Visitor-facing chat history restore. Given a sessionId (kept in the
 * visitor's localStorage), return the prior turns so a refresh / return
 * visit picks up the conversation where they left off.
 *
 * Public; only returns rows for the requested session — sessionId is high-
 * entropy (nanoid 16) so guessing another visitor's id is impractical.
 */
router.get(
  "/public/bots/:publicId/messages",
  async (req, res): Promise<void> => {
    const params = GetPublicBotParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const sessionId =
      typeof req.query.sessionId === "string" ? req.query.sessionId.trim() : "";
    if (!sessionId || sessionId.length < 8 || sessionId.length > 64) {
      res.status(400).json({ error: "Missing or invalid sessionId" });
      return;
    }
    const [kb] = await db
      .select()
      .from(knowledgeBasesTable)
      .where(eq(knowledgeBasesTable.publicId, params.data.publicId));
    if (!kb || !kb.isPublic) {
      res.status(404).json({ error: "Bot not found" });
      return;
    }
    const rows = await db
      .select()
      .from(chatMessagesTable)
      .where(
        and(
          eq(chatMessagesTable.knowledgeBaseId, kb.id),
          eq(chatMessagesTable.sessionId, sessionId),
        ),
      )
      .orderBy(chatMessagesTable.createdAt)
      .limit(200);
    // The cutoff is today's, which matches the stored scores unless the
    // server switched embedders since the answer was given.
    const threshold = lowConfidenceThreshold();
    res.json(
      rows.map((m) => ({
        id: m.id,
        role: m.role as "user" | "assistant",
        content: m.content,
        feedback: (m.feedback as "up" | "down" | null) ?? null,
        sources: m.role === "assistant" ? (m.retrievalSources ?? []) : [],
        retrievalMaxScore: m.retrievalMaxScore,
        lowConfidenceThreshold: threshold,
        createdAt: m.createdAt.toISOString(),
      })),
    );
  },
);

// Both rows of a turn go in with one insert, so defaultNow() would give them
// the same timestamp and a reloaded chat could show the answer above its
// question. The answer is stamped at least 1 ms after the question.
function answeredAfter(askedAt: Date): Date {
  return new Date(Math.max(Date.now(), askedAt.getTime() + 1));
}

router.post("/public/bots/:publicId/chat", ...chatAbuseGuards, async (req, res): Promise<void> => {
  const params = ChatWithPublicBotParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const parsed = ChatWithPublicBotBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [kb] = await db
    .select()
    .from(knowledgeBasesTable)
    .where(eq(knowledgeBasesTable.publicId, params.data.publicId));
  if (!kb || !kb.isPublic) {
    res.status(404).json({ error: "Bot not found" });
    return;
  }

  // Enforce owner's monthly message quota — reset stale period first, then
  // do an atomic compare-and-increment so concurrent requests can't overshoot.
  let [owner] = await db.select().from(usersTable).where(eq(usersTable.id, kb.userId));
  if (!owner) {
    res.status(404).json({ error: "Bot owner missing" });
    return;
  }
  owner = await resetMonthlyCounterIfNeeded(owner);
  const consumed = await tryConsumeMessageQuota(owner.id);
  if (!consumed) {
    res.status(429).json({
      error: "This bot has reached its monthly message limit. Please contact the owner.",
    });
    return;
  }

  const sessionId = parsed.data.sessionId || nanoid(16);
  const userMessage = parsed.data.message.trim();
  const askedAt = new Date();

  let retrieved;
  try {
    retrieved = await retrieveChunks(kb.id, userMessage, 5);
  } catch (err) {
    req.log.error({ err }, "Retrieval failed");
    res.status(502).json({ error: "Failed to retrieve context" });
    return;
  }

  // Capture retrieval-quality metadata for the closed feedback loop. The
  // owner's Analytics tab uses these to flag low-confidence answers and
  // surface "top cited sources".
  const retrievalMaxScore =
    retrieved.length > 0
      ? retrieved.reduce((max, r) => Math.max(max, r.score ?? 0), 0)
      : null;
  const sources = toSources(retrieved);

  const context = retrieved
    .map((r, i) => `[${i + 1}] (${r.title})\n${r.content}`)
    .join("\n\n");

  const systemPrompt =
    (kb.systemPrompt && kb.systemPrompt.trim()) ||
    "You are a helpful assistant. Answer using the provided context. If the answer is not in the context, say you don't know.";

  const history = (parsed.data.history ?? []).slice(-8).map((t) => ({
    role: t.role as "user" | "assistant",
    content: t.content,
  }));

  let reply = "";
  if (isMockMode()) {
    reply = mockChatReply(userMessage, retrieved, lowConfidenceThreshold());
  } else {
    try {
      const completion = await getOpenAIClient().chat.completions.create({
        model: CHAT_MODEL,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "system", content: contextInstruction(context) },
          ...history,
          { role: "user", content: userMessage },
        ],
        temperature: 0.2,
      });
      reply = completion.choices[0]?.message?.content?.trim() ?? "";
    } catch (err) {
      req.log.error({ err }, "Chat completion failed");
      res.status(502).json({ error: "Chat completion failed" });
      return;
    }
  }

  // Persist messages. The assistant id is generated client-side and echoed
  // back so the public chat UI can address it for thumbs feedback later.
  const assistantMessageId = nanoid();
  const retrievalDocIds = citedDocumentIds(reply, sources);
  await db.insert(chatMessagesTable).values([
    {
      id: nanoid(),
      knowledgeBaseId: kb.id,
      sessionId,
      role: "user",
      content: userMessage,
      createdAt: askedAt,
    },
    {
      id: assistantMessageId,
      knowledgeBaseId: kb.id,
      sessionId,
      role: "assistant",
      content: reply,
      createdAt: answeredAfter(askedAt),
      retrievalMaxScore,
      retrievalDocIds: retrievalDocIds.length > 0 ? retrievalDocIds : null,
      retrievalSources: sources,
    },
  ]);

  res.json({
    reply,
    sessionId,
    messageId: assistantMessageId,
    sources,
  });
});

// ---------------------------------------------------------------------------
// Streaming variant (Server-Sent Events).
//
// Same retrieval + quota + persistence as the JSON endpoint above, but the
// model reply is streamed back token-by-token so the UI can render the answer
// as it's generated. Wire format:
//   data: {"type":"meta", sessionId, messageId, sources}\n\n
//   data: {"type":"token", "text":"..."}\n\n   (repeated)
//   data: {"type":"done"}\n\n
//   data: {"type":"error","error":"..."}\n\n   (on failure mid-stream)
// In demo mode the quoted answer is streamed word by word so the visible
// behaviour matches production.
// ---------------------------------------------------------------------------
router.post("/public/bots/:publicId/chat/stream", ...chatAbuseGuards, async (req, res): Promise<void> => {
  const params = ChatWithPublicBotParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const parsed = ChatWithPublicBotBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [kb] = await db
    .select()
    .from(knowledgeBasesTable)
    .where(eq(knowledgeBasesTable.publicId, params.data.publicId));
  if (!kb || !kb.isPublic) {
    res.status(404).json({ error: "Bot not found" });
    return;
  }

  let [owner] = await db.select().from(usersTable).where(eq(usersTable.id, kb.userId));
  if (!owner) {
    res.status(404).json({ error: "Bot owner missing" });
    return;
  }
  owner = await resetMonthlyCounterIfNeeded(owner);
  const consumed = await tryConsumeMessageQuota(owner.id);
  if (!consumed) {
    res.status(429).json({
      error: "This bot has reached its monthly message limit. Please contact the owner.",
    });
    return;
  }

  const sessionId = parsed.data.sessionId || nanoid(16);
  const userMessage = parsed.data.message.trim();
  const askedAt = new Date();

  let retrieved;
  try {
    retrieved = await retrieveChunks(kb.id, userMessage, 5);
  } catch (err) {
    req.log.error({ err }, "Retrieval failed");
    res.status(502).json({ error: "Failed to retrieve context" });
    return;
  }

  const retrievalMaxScore =
    retrieved.length > 0
      ? retrieved.reduce((max, r) => Math.max(max, r.score ?? 0), 0)
      : null;
  const sources = toSources(retrieved);

  // Switch to SSE.
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no"); // disable nginx buffering if any
  res.flushHeaders?.();

  const assistantMessageId = nanoid();
  const send = (evt: ChatStreamEvent): void => {
    res.write(`data: ${JSON.stringify(evt)}\n\n`);
  };

  send({
    type: "meta",
    sessionId,
    messageId: assistantMessageId,
    sources,
    lowConfidenceThreshold: lowConfidenceThreshold(),
  });

  // Surface client disconnects so we can stop work early.
  let aborted = false;
  req.on("close", () => { aborted = true; });

  const context = retrieved
    .map((r, i) => `[${i + 1}] (${r.title})\n${r.content}`)
    .join("\n\n");

  const systemPrompt =
    (kb.systemPrompt && kb.systemPrompt.trim()) ||
    "You are a helpful assistant. Answer using the provided context. If the answer is not in the context, say you don't know.";

  const history = (parsed.data.history ?? []).slice(-8).map((t) => ({
    role: t.role as "user" | "assistant",
    content: t.content,
  }));

  let fullReply = "";
  try {
    if (isMockMode()) {
      // Stream the quoted answer a word at a time, after a short pause that
      // stands in for model latency, so demo mode looks like the real path.
      const text = mockChatReply(userMessage, retrieved, lowConfidenceThreshold());
      await new Promise((r) => setTimeout(r, 450));
      for (const word of text.match(/\S+\s*/g) ?? []) {
        if (aborted) break;
        fullReply += word;
        send({ type: "token", text: word });
        await new Promise((r) => setTimeout(r, 22));
      }
    } else {
      const stream = await getOpenAIClient().chat.completions.create({
        model: CHAT_MODEL,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "system", content: contextInstruction(context) },
          ...history,
          { role: "user", content: userMessage },
        ],
        temperature: 0.2,
        stream: true,
      });
      for await (const part of stream) {
        if (aborted) break;
        const t = part.choices[0]?.delta?.content;
        if (t) {
          fullReply += t;
          send({ type: "token", text: t });
        }
      }
    }
  } catch (err) {
    req.log.error({ err }, "Streaming chat completion failed");
    send({ type: "error", error: "Chat completion failed mid-stream." });
    res.end();
    return;
  }

  if (aborted) {
    res.end();
    return;
  }

  // Persist both messages now that we have the full reply.
  const retrievalDocIds = citedDocumentIds(fullReply, sources);
  try {
    await db.insert(chatMessagesTable).values([
      {
        id: nanoid(),
        knowledgeBaseId: kb.id,
        sessionId,
        role: "user",
        content: userMessage,
        createdAt: askedAt,
      },
      {
        id: assistantMessageId,
        knowledgeBaseId: kb.id,
        sessionId,
        role: "assistant",
        content: fullReply,
        createdAt: answeredAfter(askedAt),
        retrievalMaxScore,
        retrievalDocIds: retrievalDocIds.length > 0 ? retrievalDocIds : null,
        retrievalSources: sources,
      },
    ]);
  } catch (err) {
    req.log.error({ err }, "Failed to persist streamed chat messages");
    // Don't fail the visible reply — the user already saw the full answer.
    // Feedback won't work for this message (no DB row), which is acceptable
    // degradation. Surface a soft warning so the client can decide what to do.
    send({ type: "error", error: "Reply was not saved (feedback unavailable)." });
  }

  send({ type: "done" });
  res.end();
});

export default router;
