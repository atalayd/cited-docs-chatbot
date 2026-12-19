import { Router, type IRouter } from "express";
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import {
  db,
  knowledgeBasesTable,
  chatMessagesTable,
  documentsTable,
} from "@workspace/db";
import {
  GetKnowledgeBaseAnalyticsParams,
  GetKnowledgeBaseAnalyticsQueryParams,
} from "@workspace/api-zod";
import { requireAuth } from "../middlewares/auth";
import { getAbuseBlockedCount } from "../middlewares/rateLimit";
import { lowConfidenceThreshold } from "../lib/openai";

const router: IRouter = Router();

/** The viewer's time zone if it is a real IANA name, otherwise UTC. */
function timeZoneOrUtc(tz: string | undefined): string {
  if (!tz) return "UTC";
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: tz }).resolvedOptions().timeZone;
  } catch {
    return "UTC";
  }
}

/** YYYY-MM-DD for the calendar day `at` falls on in `timeZone`. */
function dayIn(at: Date, timeZone: string): string {
  // en-CA formats dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(at);
}

router.get(
  "/knowledge-bases/:id/analytics",
  requireAuth,
  async (req, res): Promise<void> => {
    const params = GetKnowledgeBaseAnalyticsParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }

    const query = GetKnowledgeBaseAnalyticsQueryParams.safeParse(req.query);
    const timeZone = timeZoneOrUtc(query.success ? query.data.tz : undefined);

    // Owner check.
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

    // Answers whose best retrieval score is under this are flagged as
    // "needs a better answer". See lowConfidenceThreshold() for the values.
    const LOW_CONFIDENCE_THRESHOLD = lowConfidenceThreshold();
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const fourteenDaysAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);

    // Aggregate counts in a single round trip — counts user vs assistant
    // messages, thumbs-up/down totals, and low-confidence answers.
    const [agg] = await db
      .select({
        totalQuestions: sql<number>`sum(case when ${chatMessagesTable.role} = 'user' then 1 else 0 end)::int`,
        totalAnswers: sql<number>`sum(case when ${chatMessagesTable.role} = 'assistant' then 1 else 0 end)::int`,
        feedbackUp: sql<number>`sum(case when ${chatMessagesTable.feedback} = 'up' then 1 else 0 end)::int`,
        feedbackDown: sql<number>`sum(case when ${chatMessagesTable.feedback} = 'down' then 1 else 0 end)::int`,
        lowConfidenceCount: sql<number>`sum(case when ${chatMessagesTable.role} = 'assistant' and ${chatMessagesTable.retrievalMaxScore} is not null and ${chatMessagesTable.retrievalMaxScore} < ${LOW_CONFIDENCE_THRESHOLD} then 1 else 0 end)::int`,
      })
      .from(chatMessagesTable)
      .where(eq(chatMessagesTable.knowledgeBaseId, kb.id));

    const totalQuestions = agg?.totalQuestions ?? 0;
    const totalAnswers = agg?.totalAnswers ?? 0;
    const feedbackUp = agg?.feedbackUp ?? 0;
    const feedbackDown = agg?.feedbackDown ?? 0;
    const lowConfidenceCount = agg?.lowConfidenceCount ?? 0;
    const totalVotes = feedbackUp + feedbackDown;
    const positiveRate = totalVotes > 0 ? feedbackUp / totalVotes : 0;

    const [{ count: questionsLast7Days }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(chatMessagesTable)
      .where(
        and(
          eq(chatMessagesTable.knowledgeBaseId, kb.id),
          eq(chatMessagesTable.role, "user"),
          gte(chatMessagesTable.createdAt, sevenDaysAgo),
        ),
      );

    // Daily volume for last 14 days, by the viewer's calendar day so the
    // last bar is today where they are. Build a zero-filled scaffold and
    // merge the actual counts on top so empty days are still represented.
    const localDay = sql<string>`to_char(${chatMessagesTable.createdAt} AT TIME ZONE ${timeZone}, 'YYYY-MM-DD')`;
    const dailyRowsRes = await db
      .select({
        day: localDay,
        count: sql<number>`count(*)::int`,
      })
      .from(chatMessagesTable)
      .where(
        and(
          eq(chatMessagesTable.knowledgeBaseId, kb.id),
          eq(chatMessagesTable.role, "user"),
          gte(chatMessagesTable.createdAt, fourteenDaysAgo),
        ),
      )
      // By position: repeating localDay would bind the time zone as a second
      // parameter, and Postgres would not see the two expressions as equal.
      .groupBy(sql`1`);

    const byDay = new Map(dailyRowsRes.map((r) => [r.day, r.count]));
    const dailyVolume: Array<{ date: string; count: number }> = [];
    for (let i = 13; i >= 0; i--) {
      const key = dayIn(new Date(Date.now() - i * 24 * 60 * 60 * 1000), timeZone);
      dailyVolume.push({ date: key, count: byDay.get(key) ?? 0 });
    }

    // "Needs a better answer" — assistant messages that are either
    // thumbs-down or below the low-confidence threshold, each paired with
    // its preceding user question (most recent user message in the same
    // session, at or before the assistant message). Done in a single
    // round trip via a LATERAL join so this stays cheap even when a KB
    // has tens of thousands of conversations.
    type FlaggedRow = {
      answerId: string;
      answeredAt: Date;
      retrievalMaxScore: number | null;
      feedback: string | null;
      questionId: string;
      question: string;
      askedAt: Date;
    };
    const flaggedRes = (await db.execute(sql`
      SELECT
        f.id              AS "answerId",
        f.created_at      AS "answeredAt",
        f.retrieval_max_score AS "retrievalMaxScore",
        f.feedback        AS "feedback",
        q.id              AS "questionId",
        q.content         AS "question",
        q.created_at      AS "askedAt"
      FROM (
        SELECT id, session_id, created_at, feedback, retrieval_max_score
        FROM ${chatMessagesTable}
        WHERE ${chatMessagesTable.knowledgeBaseId} = ${kb.id}
          AND role = 'assistant'
          AND session_id IS NOT NULL
          AND (
            feedback = 'down'
            OR (retrieval_max_score IS NOT NULL
                AND retrieval_max_score < ${LOW_CONFIDENCE_THRESHOLD})
          )
        ORDER BY created_at DESC
        LIMIT 40
      ) f
      LEFT JOIN LATERAL (
        SELECT id, content, created_at
        FROM ${chatMessagesTable}
        WHERE ${chatMessagesTable.knowledgeBaseId} = ${kb.id}
          AND session_id = f.session_id
          AND role = 'user'
          -- <= because a question and its answer are inserted in one
          -- statement and share the same now() timestamp.
          AND created_at <= f.created_at
        ORDER BY created_at DESC
        LIMIT 1
      ) q ON TRUE
      WHERE q.id IS NOT NULL
      ORDER BY f.created_at DESC
    `)) as unknown as { rows?: FlaggedRow[] } | FlaggedRow[];
    const flaggedRows: FlaggedRow[] = Array.isArray(flaggedRes)
      ? flaggedRes
      : flaggedRes.rows ?? [];

    const needsBetterAnswer: Array<{
      questionId: string;
      answerId: string;
      question: string;
      askedAt: string;
      retrievalMaxScore: number | null;
      feedback: "up" | "down" | null;
    }> = [];
    const seenQuestions = new Set<string>();
    for (const r of flaggedRows) {
      if (needsBetterAnswer.length >= 10) break;
      const dedupeKey = r.question.trim().toLowerCase().slice(0, 200);
      if (seenQuestions.has(dedupeKey)) continue;
      seenQuestions.add(dedupeKey);
      needsBetterAnswer.push({
        questionId: r.questionId,
        answerId: r.answerId,
        question: r.question,
        askedAt: new Date(r.askedAt).toISOString(),
        retrievalMaxScore: r.retrievalMaxScore ?? null,
        feedback: (r.feedback as "up" | "down" | null) ?? null,
      });
    }

    // Top cited sources: unnest the retrievalDocIds jsonb arrays (the
    // documents each answer cites), count answers per document id, then join
    // back to documents for the title.
    type CitationRow = { documentId: string; citationCount: number };
    const citationRowsRes = (await db.execute(sql`
      SELECT doc_id AS "documentId", count(*)::int AS "citationCount"
      FROM ${chatMessagesTable},
           jsonb_array_elements_text(${chatMessagesTable.retrievalDocIds}) AS doc_id
      WHERE ${chatMessagesTable.knowledgeBaseId} = ${kb.id}
        AND ${chatMessagesTable.retrievalDocIds} IS NOT NULL
      GROUP BY doc_id
      ORDER BY count(*) DESC
      LIMIT 5
    `)) as unknown as { rows?: CitationRow[] } | CitationRow[];
    const citationRows: CitationRow[] = Array.isArray(citationRowsRes)
      ? citationRowsRes
      : citationRowsRes.rows ?? [];

    let topSources: Array<{
      documentId: string;
      title: string;
      citationCount: number;
    }> = [];
    if (citationRows.length > 0) {
      const docIds = citationRows.map((r) => r.documentId);
      const docs = await db
        .select({ id: documentsTable.id, title: documentsTable.title })
        .from(documentsTable)
        .where(inArray(documentsTable.id, docIds));
      const titleById = new Map(docs.map((d) => [d.id, d.title]));
      topSources = citationRows
        .map((r) => ({
          documentId: r.documentId,
          title: titleById.get(r.documentId) ?? "(deleted document)",
          citationCount: r.citationCount,
        }));
    }

    res.json({
      totalQuestions,
      totalAnswers,
      feedbackUp,
      feedbackDown,
      positiveRate,
      lowConfidenceCount,
      lowConfidenceThreshold: LOW_CONFIDENCE_THRESHOLD,
      questionsLast7Days: questionsLast7Days ?? 0,
      dailyVolume,
      needsBetterAnswer,
      topSources,
      // Per-bot tally of requests blocked by the anonymous-chat abuse guards
      // (per-IP rate limit + honeypot). In-memory and reset on process
      // restart, which is fine — it's a "is the wall doing anything?" signal,
      // not an audit log.
      abuseBlockedCount: getAbuseBlockedCount(kb.publicId),
    });
  },
);

export default router;
