import { Router, type IRouter } from "express";
import { and, desc, eq, gte, sql, inArray } from "drizzle-orm";
import {
  db,
  knowledgeBasesTable,
  documentsTable,
  documentChunksTable,
  chatMessagesTable,
} from "@workspace/db";
import { requireAuth } from "../middlewares/auth";

const router: IRouter = Router();

router.get("/dashboard/summary", requireAuth, async (req, res): Promise<void> => {
  const userId = req.appUser!.id;

  const kbs = await db
    .select({ id: knowledgeBasesTable.id, name: knowledgeBasesTable.name, createdAt: knowledgeBasesTable.createdAt })
    .from(knowledgeBasesTable)
    .where(eq(knowledgeBasesTable.userId, userId));

  const kbIds = kbs.map((k) => k.id);

  let documentCount = 0;
  let totalMessages = 0;
  let messagesLast7Days = 0;
  let recentMessages: Array<{ id: string; knowledgeBaseId: string; content: string; createdAt: Date }> = [];
  let topBots: Array<{ knowledgeBaseId: string; messageCount: number }> = [];

  if (kbIds.length > 0) {
    const [{ count: docCount }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(documentsTable)
      .where(inArray(documentsTable.knowledgeBaseId, kbIds));
    documentCount = docCount ?? 0;

    // "Messages" here means questions visitors sent, the unit the monthly
    // quota counts. Bot replies are not counted.
    const [{ count: totalMsg }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(chatMessagesTable)
      .where(
        and(
          inArray(chatMessagesTable.knowledgeBaseId, kbIds),
          eq(chatMessagesTable.role, "user"),
        ),
      );
    totalMessages = totalMsg ?? 0;

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const [{ count: weekMsg }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(chatMessagesTable)
      .where(
        and(
          inArray(chatMessagesTable.knowledgeBaseId, kbIds),
          eq(chatMessagesTable.role, "user"),
          gte(chatMessagesTable.createdAt, sevenDaysAgo),
        ),
      );
    messagesLast7Days = weekMsg ?? 0;

    recentMessages = await db
      .select({
        id: chatMessagesTable.id,
        knowledgeBaseId: chatMessagesTable.knowledgeBaseId,
        content: chatMessagesTable.content,
        createdAt: chatMessagesTable.createdAt,
      })
      .from(chatMessagesTable)
      .where(
        and(
          inArray(chatMessagesTable.knowledgeBaseId, kbIds),
          eq(chatMessagesTable.role, "user"),
        ),
      )
      .orderBy(desc(chatMessagesTable.createdAt))
      .limit(8);

    topBots = await db
      .select({
        knowledgeBaseId: chatMessagesTable.knowledgeBaseId,
        messageCount: sql<number>`count(*)::int`,
      })
      .from(chatMessagesTable)
      .where(
        and(
          inArray(chatMessagesTable.knowledgeBaseId, kbIds),
          eq(chatMessagesTable.role, "user"),
        ),
      )
      .groupBy(chatMessagesTable.knowledgeBaseId)
      .orderBy(desc(sql`count(*)`))
      .limit(5);
  }

  const kbMap = new Map(kbs.map((k) => [k.id, k]));

  const recentActivity = recentMessages.map((m) => ({
    id: m.id,
    kind: "message" as const,
    knowledgeBaseId: m.knowledgeBaseId,
    knowledgeBaseName: kbMap.get(m.knowledgeBaseId)?.name ?? "Unknown",
    summary: m.content.slice(0, 140),
    createdAt: m.createdAt.toISOString(),
  }));

  res.json({
    knowledgeBaseCount: kbs.length,
    documentCount,
    totalMessages,
    messagesLast7Days,
    recentActivity,
    topBots: topBots
      .map((t) => {
        const kb = kbMap.get(t.knowledgeBaseId);
        if (!kb) return null;
        return {
          knowledgeBaseId: t.knowledgeBaseId,
          name: kb.name,
          messageCount: t.messageCount,
        };
      })
      .filter((x): x is { knowledgeBaseId: string; name: string; messageCount: number } => x !== null),
  });
});

export default router;
