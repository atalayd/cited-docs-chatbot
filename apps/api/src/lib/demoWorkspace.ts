import { eq, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import {
  db,
  chatMessagesTable,
  documentChunksTable,
  documentsTable,
  knowledgeBasesTable,
  usersTable,
} from "@workspace/db";
import { chunkText } from "./chunking";
import { embedTexts, lowConfidenceThreshold, mockChatReply } from "./openai";
import { citedDocumentIds, retrieveChunks, toSources } from "./retrieval";
import { isMockMode } from "./env";
import { ensureLocalUser } from "../middlewares/auth";
import { DEMO_DOCS, DEMO_HISTORY, DEMO_KB } from "./demoContent";
import { logger } from "./logger";

export const DEMO_KB_PUBLIC_ID = "acme-handbook";
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Gives the local demo user a ready-to-use knowledge base: two made-up
 * documents, starter questions, and (in demo-answer mode) two weeks of past
 * questions so the Conversations and Analytics tabs aren't empty. Does
 * nothing if the user already has a knowledge base, so a real database is
 * only seeded once.
 */
export async function seedDemoWorkspace(): Promise<void> {
  const user = await ensureLocalUser();
  const existing = await db
    .select({ id: knowledgeBasesTable.id })
    .from(knowledgeBasesTable)
    .where(eq(knowledgeBasesTable.userId, user.id))
    .limit(1);
  if (existing.length > 0) return;

  const kbId = nanoid();
  await db.insert(knowledgeBasesTable).values({
    id: kbId,
    publicId: DEMO_KB_PUBLIC_ID,
    userId: user.id,
    isPublic: true,
    ...DEMO_KB,
  });

  for (const doc of DEMO_DOCS) {
    const docId = nanoid();
    const chunks = chunkText(doc.content);
    const embeddings = await embedTexts(chunks);
    await db.insert(documentsTable).values({
      id: docId,
      knowledgeBaseId: kbId,
      title: doc.title,
      charCount: doc.content.length,
      status: "ready",
    });
    await db.insert(documentChunksTable).values(
      chunks.map((content, i) => ({
        id: nanoid(),
        documentId: docId,
        knowledgeBaseId: kbId,
        chunkIndex: i,
        content,
        embedding: embeddings[i],
      })),
    );
  }

  // Replaying history needs an answer per question; with a real OpenAI key
  // that would mean paid calls on every boot, so only demo mode does it.
  if (isMockMode()) {
    const now = new Date();
    let askedThisMonth = 0;
    for (const h of DEMO_HISTORY) {
      const retrieved = await retrieveChunks(kbId, h.question, 5);
      const reply = mockChatReply(h.question, retrieved, lowConfidenceThreshold());
      const askedAt = new Date(Date.now() - h.daysAgo * DAY_MS - 3 * 60 * 60 * 1000);
      const sessionId = nanoid(16);
      if (
        askedAt.getUTCFullYear() === now.getUTCFullYear() &&
        askedAt.getUTCMonth() === now.getUTCMonth()
      ) {
        askedThisMonth++;
      }
      await db.insert(chatMessagesTable).values([
        {
          id: nanoid(),
          knowledgeBaseId: kbId,
          sessionId,
          role: "user",
          content: h.question,
          createdAt: askedAt,
        },
        {
          id: nanoid(),
          knowledgeBaseId: kbId,
          sessionId,
          role: "assistant",
          content: reply,
          feedback: h.feedback ?? null,
          retrievalMaxScore: retrieved.reduce((max, r) => Math.max(max, r.score), 0),
          retrievalDocIds: citedDocumentIds(reply, retrieved),
          retrievalSources: toSources(retrieved),
          createdAt: new Date(askedAt.getTime() + 2000),
        },
      ]);
    }
    // Count the replayed questions against this month's quota, the same way
    // a live question is counted, so the usage meter agrees with the history.
    await db
      .update(usersTable)
      .set({ monthlyMessagesUsed: sql`${usersTable.monthlyMessagesUsed} + ${askedThisMonth}` })
      .where(eq(usersTable.id, user.id));
  }

  logger.info({ publicId: DEMO_KB_PUBLIC_ID }, "Seeded the demo knowledge base");
}
