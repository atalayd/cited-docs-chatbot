import { format } from "date-fns";
import {
  BarChart3,
  ThumbsUp,
  ThumbsDown,
  AlertTriangle,
  FileText,
  TrendingUp,
  HelpCircle,
  ShieldCheck,
} from "lucide-react";
import { useGetKnowledgeBaseAnalytics } from "@workspace/api-client-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { motion, useReducedMotion } from "framer-motion";
import { Reveal, RevealGroup } from "@/components/reveal";
import { cn } from "@/lib/utils";

/**
 * The closed feedback loop, owner-side. Surfaces:
 *   - High-level health (positive rate, low-confidence count, weekly volume)
 *   - The 14-day question volume sparkline
 *   - "Needs a better answer" — the actual moat: every question the bot
 *     fluffed gets a card with an "add a doc to fix this" affordance.
 *   - Top cited sources — what's load-bearing in the KB.
 */
export function AnalyticsTab({ knowledgeBaseId }: { knowledgeBaseId: string }) {
  const { data, isLoading } = useGetKnowledgeBaseAnalytics(
    knowledgeBaseId,
    { tz: Intl.DateTimeFormat().resolvedOptions().timeZone },
    { query: { queryKey: ["kb-analytics", knowledgeBaseId] } },
  );
  const reduceMotion = useReducedMotion();

  if (isLoading || !data) {
    return (
      <div className="space-y-6" data-testid="analytics-loading">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28 w-full rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-44 w-full rounded-xl" />
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    );
  }

  const totalVotes = data.feedbackUp + data.feedbackDown;
  const positivePct = Math.round((data.positiveRate ?? 0) * 100);
  const maxDaily = Math.max(1, ...data.dailyVolume.map((d) => d.count));
  const lowConfidencePct =
    data.totalAnswers > 0
      ? Math.round((data.lowConfidenceCount / data.totalAnswers) * 100)
      : 0;

  return (
    <div className="space-y-6" data-testid="analytics-tab">
      {/* Top stat row */}
      <RevealGroup className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 wide:grid-cols-5 gap-4">
        <Reveal>
          <StatCard
            icon={<HelpCircle className="w-4 h-4" />}
            label="Total questions"
            value={data.totalQuestions.toLocaleString()}
            sub={`${data.questionsLast7Days.toLocaleString()} in the last 7 days`}
            tone="default"
          />
        </Reveal>
        <Reveal>
          <StatCard
            icon={<ThumbsUp className="w-4 h-4" />}
            label="Positive rate"
            value={totalVotes > 0 ? `${positivePct}%` : "—"}
            sub={
              totalVotes > 0
                ? `${data.feedbackUp} up · ${data.feedbackDown} down`
                : "No votes yet"
            }
            tone={
              totalVotes === 0
                ? "default"
                : positivePct >= 75
                  ? "good"
                  : positivePct >= 50
                    ? "warn"
                    : "bad"
            }
          />
        </Reveal>
        <Reveal>
          <StatCard
            icon={<AlertTriangle className="w-4 h-4" />}
            label="Low-confidence"
            value={data.lowConfidenceCount.toLocaleString()}
            sub={
              data.totalAnswers > 0
                ? `${lowConfidencePct}% scored under ${data.lowConfidenceThreshold.toFixed(2)}`
                : "Waiting for first question"
            }
            tone={
              data.totalAnswers === 0
                ? "default"
                : lowConfidencePct >= 30
                  ? "bad"
                  : lowConfidencePct >= 15
                    ? "warn"
                    : "good"
            }
          />
        </Reveal>
        <Reveal>
          <StatCard
            icon={<TrendingUp className="w-4 h-4" />}
            label="Top cited source"
            value={data.topSources[0]?.title ?? "—"}
            sub={
              data.topSources[0]
                ? citationLabel(data.topSources[0].citationCount)
                : "No answers cited yet"
            }
            tone="default"
            valueClass="text-base line-clamp-2"
          />
        </Reveal>
        <Reveal>
          <StatCard
            icon={<ShieldCheck className="w-4 h-4" />}
            label="Abuse blocked"
            value={(data.abuseBlockedCount ?? 0).toLocaleString()}
            sub={
              (data.abuseBlockedCount ?? 0) > 0
                ? "Rate-limit + honeypot hits since last server restart"
                : "No spam blocked yet"
            }
            tone={(data.abuseBlockedCount ?? 0) > 0 ? "warn" : "default"}
          />
        </Reveal>
      </RevealGroup>

      {/* 14-day sparkline */}
      <Reveal>
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base font-semibold">
                  Question volume, last 14 days
                </CardTitle>
                <CardDescription className="text-xs">
                  How many questions readers asked your bot each day.
                </CardDescription>
              </div>
              <BarChart3 className="w-4 h-4 text-muted-foreground" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="flex items-end gap-1 h-24" data-testid="daily-volume-chart">
              {data.dailyVolume.map((d, i) => {
                const h = (d.count / maxDaily) * 100;
                return (
                  <div
                    key={d.date}
                    className="flex-1 h-full flex flex-col justify-end items-center group"
                    title={`${d.date}: ${d.count} question${d.count === 1 ? "" : "s"}`}
                  >
                    <motion.div
                      className="w-full origin-bottom bg-primary/35 group-hover:bg-primary/60 rounded-sm transition-colors"
                      style={{ height: `${Math.max(2, h)}%` }}
                      initial={reduceMotion ? false : { transform: "scaleY(0)" }}
                      whileInView={{ transform: "scaleY(1)" }}
                      viewport={{ once: true }}
                      transition={{ duration: 0.4, ease: [0.23, 1, 0.32, 1], delay: i * 0.025 }}
                    />
                  </div>
                );
              })}
            </div>
            <div className="flex justify-between mt-2 text-[10px] text-muted-foreground">
              <span>{data.dailyVolume[0]?.date}</span>
              <span>{data.dailyVolume[data.dailyVolume.length - 1]?.date}</span>
            </div>
          </CardContent>
        </Card>
      </Reveal>

      {/* Needs a better answer */}
      <Reveal>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">
              Needs a better answer
            </CardTitle>
            <CardDescription className="text-xs">
              Questions a reader marked unhelpful, or where no passage scored
              above the cutoff. Add a document that covers one and the next
              person who asks gets a cited answer.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {data.needsBetterAnswer.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted-foreground">
                Nothing here yet. Questions the documents don't cover, and
                answers marked unhelpful, show up in this list.
              </div>
            ) : (
              <ul className="divide-y" data-testid="needs-better-list">
                {data.needsBetterAnswer.map((q) => (
                  <li
                    key={q.answerId}
                    className="flex items-start justify-between gap-4 px-6 py-4"
                    data-testid={`needs-better-row-${q.answerId}`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-sm text-foreground line-clamp-2">
                        {q.question}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                        <span>
                          Asked {format(new Date(q.askedAt), "MMM d, h:mm a")}
                        </span>
                        {q.feedback === "down" && (
                          <Badge
                            variant="secondary"
                            className="bg-rose-50 text-rose-600 dark:bg-rose-900/30 dark:text-rose-400 gap-1"
                          >
                            <ThumbsDown className="w-3 h-3" />
                            Reader marked unhelpful
                          </Badge>
                        )}
                        {typeof q.retrievalMaxScore === "number" && (
                          <span className="font-mono">
                            best match{" "}
                            <span
                              className={cn(
                                "font-semibold",
                                q.retrievalMaxScore < data.lowConfidenceThreshold
                                  ? "text-rose-600 dark:text-rose-400"
                                  : "text-emerald-600 dark:text-emerald-400",
                              )}
                            >
                              {q.retrievalMaxScore.toFixed(2)}
                            </span>
                          </span>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </Reveal>

      {/* Top sources */}
      <Reveal>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">
              Top cited sources
            </CardTitle>
            <CardDescription className="text-xs">
              The documents cited most often. Most answers come from these, so
              they are the ones to keep up to date.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {data.topSources.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted-foreground">
                No citations yet. Once readers start asking questions, the
                docs the bot cites will appear here.
              </div>
            ) : (
              <ul className="divide-y" data-testid="top-sources-list">
                {data.topSources.map((s) => (
                  <li
                    key={s.documentId}
                    className="flex items-center justify-between gap-4 px-6 py-4"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="p-2 rounded-md bg-blue-50 text-blue-600 dark:bg-blue-900/20 dark:text-blue-400 shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                      <p className="text-sm font-medium truncate">{s.title}</p>
                    </div>
                    <Badge variant="secondary" className="font-mono shrink-0">
                      {citationLabel(s.citationCount)}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </Reveal>
    </div>
  );
}

function citationLabel(count: number): string {
  return `${count.toLocaleString()} ${count === 1 ? "citation" : "citations"}`;
}

interface StatCardProps {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
  tone: "default" | "good" | "warn" | "bad";
  valueClass?: string;
}

function StatCard({ icon, label, value, sub, tone, valueClass }: StatCardProps) {
  const toneClass =
    tone === "good"
      ? "text-emerald-600 dark:text-emerald-400"
      : tone === "warn"
        ? "text-amber-600 dark:text-amber-400"
        : tone === "bad"
          ? "text-rose-600 dark:text-rose-400"
          : "text-foreground";
  return (
    <Card className="h-full">
      <CardContent className="p-4 space-y-1.5">
        <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground">
          {icon}
          <span className="font-medium">{label}</span>
        </div>
        <div
          className={cn(
            "text-2xl font-bold tracking-tight",
            toneClass,
            valueClass,
          )}
        >
          {value}
        </div>
        <p className="text-xs text-muted-foreground line-clamp-2">{sub}</p>
      </CardContent>
    </Card>
  );
}
