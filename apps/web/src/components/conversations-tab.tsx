import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import {
  ChevronDown,
  ChevronRight,
  MessageSquare,
  ThumbsDown,
  ThumbsUp,
  AlertTriangle,
  Loader2,
} from "lucide-react";
import { useGetKnowledgeBaseAnalytics } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface SessionRow {
  sessionId: string;
  firstAt: string;
  lastAt: string;
  msgCount: number;
  userMsgCount: number;
  hasDownvote: boolean;
  minScore: number | null;
  firstUserMessage: string | null;
}

interface SessionMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  feedback: "up" | "down" | null;
  retrievalMaxScore: number | null;
  createdAt: string;
}

type Filter = "all" | "downvoted" | "low-confidence";

function isLowScore(s: SessionRow, cutoff: number | undefined): boolean {
  return cutoff !== undefined && s.minScore != null && s.minScore < cutoff;
}

/**
 * Owner-facing conversations browser. Replaces the flat 100-message list
 * with a session-grouped view: filter by feedback / low confidence,
 * expand a row to see the full thread.
 */
export function ConversationsTab({ knowledgeBaseId }: { knowledgeBaseId: string }) {
  // The cutoff depends on the embedder the server runs with; analytics
  // reports it. Until it arrives nothing is scored, so the count and the
  // badges never use a guessed cutoff that the real one would contradict.
  const { data: analytics, isError: analyticsFailed } = useGetKnowledgeBaseAnalytics(
    knowledgeBaseId,
    { tz: Intl.DateTimeFormat().resolvedOptions().timeZone },
    { query: { queryKey: ["kb-analytics", knowledgeBaseId] } },
  );
  const lowCutoff = analytics?.lowConfidenceThreshold;
  const [sessions, setSessions] = useState<SessionRow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [thread, setThread] = useState<{
    sessionId: string;
    loading: boolean;
    messages?: SessionMessage[];
    error?: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const r = await fetch(`/api/knowledge-bases/${knowledgeBaseId}/sessions`, {
          credentials: "include",
        });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const rows = (await r.json()) as SessionRow[];
        if (!cancelled) setSessions(rows);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [knowledgeBaseId]);

  const filtered = useMemo(() => {
    if (!sessions) return [];
    if (filter === "downvoted") return sessions.filter((s) => s.hasDownvote);
    if (filter === "low-confidence")
      return sessions.filter((s) => isLowScore(s, lowCutoff));
    return sessions;
  }, [sessions, filter, lowCutoff]);

  const counts = useMemo(() => {
    if (!sessions) return { all: 0, downvoted: 0, low: null };
    return {
      all: sessions.length,
      downvoted: sessions.filter((s) => s.hasDownvote).length,
      low:
        lowCutoff === undefined
          ? null
          : sessions.filter((s) => isLowScore(s, lowCutoff)).length,
    };
  }, [sessions, lowCutoff]);

  const expand = async (sid: string) => {
    if (expanded === sid) {
      setExpanded(null);
      return;
    }
    setExpanded(sid);
    setThread({ sessionId: sid, loading: true });
    try {
      const r = await fetch(
        `/api/knowledge-bases/${knowledgeBaseId}/sessions/${encodeURIComponent(sid)}/messages`,
        { credentials: "include" },
      );
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = (await r.json()) as SessionMessage[];
      setThread({ sessionId: sid, loading: false, messages: data });
    } catch (err) {
      setThread({
        sessionId: sid,
        loading: false,
        error: err instanceof Error ? err.message : "Failed to load thread.",
      });
    }
  };

  return (
    <Card data-testid="conversations-tab">
      <CardHeader>
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <CardTitle className="text-lg">Conversations</CardTitle>
            <CardDescription>
              Grouped by visitor session. Click a row to see the full thread.
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-1">
            <FilterChip
              active={filter === "all"}
              onClick={() => setFilter("all")}
              label={`All`}
              count={counts.all}
              testId="filter-all"
            />
            <FilterChip
              active={filter === "downvoted"}
              onClick={() => setFilter("downvoted")}
              label={
                <span className="inline-flex items-center gap-1">
                  <ThumbsDown className="w-3 h-3" /> Down-voted
                </span>
              }
              count={counts.downvoted}
              testId="filter-downvoted"
            />
            <FilterChip
              active={filter === "low-confidence"}
              onClick={() => setFilter("low-confidence")}
              disabled={counts.low === null}
              label={
                <span className="inline-flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" /> Low-confidence
                </span>
              }
              count={counts.low}
              testId="filter-low-confidence"
            />
          </div>
        </div>
        {analyticsFailed && (
          <p className="text-sm text-muted-foreground" role="status">
            Confidence scores didn't load, so the Low-confidence filter is off. Reload the page to try again.
          </p>
        )}
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        ) : error ? (
          <div className="rounded-md border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
            Couldn't load conversations: {error}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <MessageSquare className="h-10 w-10 text-muted-foreground/30 mb-3" />
            <p className="text-sm font-medium">
              {filter === "all"
                ? "No conversations yet"
                : "No conversations match this filter"}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {filter === "all"
                ? "Share your bot link to start getting messages."
                : "Try switching back to All to see every session."}
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {filtered.map((s) => {
              const isOpen = expanded === s.sessionId;
              const isLow = isLowScore(s, lowCutoff);
              return (
                <div
                  key={s.sessionId}
                  className={cn(
                    "rounded-lg border bg-card transition-colors",
                    isOpen && "border-primary/40 shadow-sm",
                  )}
                  data-testid={`session-row-${s.sessionId}`}
                >
                  <button
                    type="button"
                    onClick={() => expand(s.sessionId)}
                    className="w-full text-left p-3 flex items-start gap-3"
                  >
                    {isOpen ? (
                      <ChevronDown className="w-4 h-4 mt-0.5 shrink-0 text-muted-foreground" />
                    ) : (
                      <ChevronRight className="w-4 h-4 mt-0.5 shrink-0 text-muted-foreground" />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium line-clamp-1">
                        {s.firstUserMessage || "(no user message)"}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px] text-muted-foreground">
                        <span>{format(new Date(s.lastAt), "MMM d, h:mm a")}</span>
                        <span aria-hidden>·</span>
                        <span>
                          {s.msgCount} message{s.msgCount === 1 ? "" : "s"}
                        </span>
                        {s.hasDownvote && (
                          <Badge variant="destructive" className="h-4 text-[9px] px-1.5">
                            <ThumbsDown className="w-2.5 h-2.5 mr-0.5" /> down-voted
                          </Badge>
                        )}
                        {isLow && (
                          <Badge
                            variant="secondary"
                            className="h-4 text-[9px] px-1.5 bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200"
                          >
                            <AlertTriangle className="w-2.5 h-2.5 mr-0.5" />
                            low score ({(s.minScore ?? 0).toFixed(2)})
                          </Badge>
                        )}
                      </div>
                    </div>
                  </button>

                  {isOpen && thread?.sessionId === s.sessionId && (
                    <div className="border-t bg-muted/20 p-3 space-y-2">
                      {thread.loading ? (
                        <div className="flex items-center justify-center py-6 text-muted-foreground text-xs">
                          <Loader2 className="w-3.5 h-3.5 animate-spin mr-2" /> Loading thread…
                        </div>
                      ) : thread.error ? (
                        <p className="text-xs text-destructive">{thread.error}</p>
                      ) : (
                        thread.messages?.map((m) => (
                          <div
                            key={m.id}
                            className={cn(
                              "rounded-md p-2.5 border text-xs",
                              m.role === "user"
                                ? "bg-muted/40 ml-6"
                                : "bg-card mr-6",
                            )}
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground">
                                {m.role === "user" ? "Visitor" : "Bot"}
                              </span>
                              <span className="text-[10px] text-muted-foreground">
                                {format(new Date(m.createdAt), "h:mm:ss a")}
                              </span>
                            </div>
                            <p className="whitespace-pre-wrap leading-relaxed">{m.content}</p>
                            {(m.feedback || m.retrievalMaxScore != null) && (
                              <div className="flex items-center gap-2 mt-1.5">
                                {m.feedback === "up" && (
                                  <Badge
                                    variant="secondary"
                                    className="text-[9px] h-4 bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"
                                  >
                                    <ThumbsUp className="w-2.5 h-2.5 mr-0.5" /> helpful
                                  </Badge>
                                )}
                                {m.feedback === "down" && (
                                  <Badge variant="destructive" className="text-[9px] h-4">
                                    <ThumbsDown className="w-2.5 h-2.5 mr-0.5" /> not helpful
                                  </Badge>
                                )}
                                {m.retrievalMaxScore != null && (
                                  <span className="text-[10px] text-muted-foreground font-mono">
                                    best match {m.retrievalMaxScore.toFixed(2)}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function FilterChip({
  active,
  onClick,
  label,
  count,
  testId,
  disabled,
}: {
  active: boolean;
  onClick: () => void;
  label: React.ReactNode;
  /** null while the number isn't known yet. */
  count: number | null;
  testId?: string;
  disabled?: boolean;
}) {
  return (
    <Button
      type="button"
      size="sm"
      variant={active ? "default" : "outline"}
      onClick={onClick}
      disabled={disabled}
      className="h-7 px-2.5 text-xs gap-1.5"
      data-testid={testId}
    >
      {label}
      <span
        className={cn(
          "text-[10px] rounded px-1.5 py-0.5 font-mono",
          active ? "bg-primary-foreground/20" : "bg-muted",
        )}
      >
        {count ?? "·"}
      </span>
    </Button>
  );
}
