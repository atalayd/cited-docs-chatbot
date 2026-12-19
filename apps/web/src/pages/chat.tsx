import { useState, useRef, useEffect, useCallback } from "react";
import { format } from "date-fns";
import {
  Send,
  Bot,
  Loader2,
  AlertCircle,
  FlaskConical,
  ThumbsUp,
  ThumbsDown,
  StopCircle,
  RotateCcw,
  SquarePen,
  Copy,
  Check,
  Download,
  Sparkles,
} from "lucide-react";
import {
  useGetPublicBot,
  useSubmitMessageFeedback,
  ChatTurn,
  ApiError,
} from "@workspace/api-client-react";

type ApiErrorBody = { message?: string };
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { basePath } from "@/env";
import { Reveal } from "@/components/reveal";
import { cn } from "@/lib/utils";
import { ChatMarkdown, type CitationHandlers } from "@/components/chat-markdown";
import { RetrievalPanel, type RetrievedSource } from "@/components/retrieval-panel";
import { useRuntimeConfig } from "@/lib/runtime-config";
import { useIsMobile } from "@/hooks/use-mobile";
import { nanoid } from "nanoid";

type MessageSource = RetrievedSource;

interface ChatMessage {
  id: string;
  /** DB message id; only on persisted assistant messages. Required for feedback. */
  serverId?: string;
  role: "user" | "assistant";
  content: string;
  feedback?: "up" | "down" | null;
  sources?: MessageSource[];
  /** Score under which the server treats retrieval as a miss. */
  threshold?: number;
  /** True for the welcome bubble — never persisted, never re-generatable. */
  isWelcome?: boolean;
}

interface PublicBotWithStarters {
  publicId: string;
  name: string;
  description: string;
  welcomeMessage: string;
  accentColor: string;
  starterQuestions?: string[];
}

export default function Chat({ params }: { params: { publicId: string } }) {
  const { publicId } = params;
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [openSource, setOpenSource] = useState<{ source: MessageSource; answer: string } | null>(
    null,
  );
  // Separate from openSource so the passage stays in the dialog while it
  // fades out, instead of the box emptying and shrinking as it closes.
  const [sourceDialogOpen, setSourceDialogOpen] = useState(false);
  const [activeCite, setActiveCite] = useState<{ msgId: string; n: number } | null>(null);
  const { demoAnswers } = useRuntimeConfig();
  const isMobile = useIsMobile();
  const [openSourceText, setOpenSourceText] = useState<{
    loading: boolean;
    content?: string;
    error?: string;
  }>({ loading: false });

  // ?embed=1 strips the page-level chrome so the chat fits inside the
  // floating panel injected by the customer's embed script.
  const isEmbed =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("embed") === "1";

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const inFlightRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  const { data: botRaw, isLoading: isLoadingBot, error: botError } = useGetPublicBot(
    publicId,
    { query: { enabled: !!publicId, queryKey: ["publicBot", publicId] } },
  );
  const bot = botRaw as PublicBotWithStarters | undefined;
  const accent = bot?.accentColor || "hsl(var(--primary))";

  const feedbackMutation = useSubmitMessageFeedback();
  const { toast } = useToast();

  // -----------------------------------------------------------------
  // Session id — stable across reloads. Used both for server-side
  // history restore and for telling the server which conversation
  // each message belongs to.
  // -----------------------------------------------------------------
  const sessionKey = `cdc-session-${publicId}`;
  const [sessionId, setSessionId] = useState<string>(() => {
    if (typeof window === "undefined") return nanoid(16);
    const existing = localStorage.getItem(sessionKey);
    if (existing && existing.length >= 8) return existing;
    const fresh = nanoid(16);
    localStorage.setItem(sessionKey, fresh);
    return fresh;
  });
  useEffect(() => {
    localStorage.setItem(sessionKey, sessionId);
  }, [sessionId, sessionKey]);

  // -----------------------------------------------------------------
  // Initial load: welcome bubble + restore prior thread (if any).
  // We only run this once after the bot has loaded. If the server
  // returns history, we splice it in *after* the welcome bubble.
  // -----------------------------------------------------------------
  const restoredRef = useRef(false);
  const startedRef = useRef(false);
  const welcomeFor = (b: PublicBotWithStarters): ChatMessage => ({
    id: nanoid(),
    role: "assistant",
    content: b.welcomeMessage || "Hi. Ask me about the documents behind this bot.",
    isWelcome: true,
  });
  useEffect(() => {
    if (!bot || restoredRef.current) return;
    const welcome = welcomeFor(bot);
    setMessages([welcome]);
    (async () => {
      try {
        const r = await fetch(
          `/api/public/bots/${publicId}/messages?sessionId=${encodeURIComponent(sessionId)}`,
          { credentials: "include" },
        );
        if (!r.ok) return;
        const rows = (await r.json()) as Array<{
          id: string;
          role: "user" | "assistant";
          content: string;
          feedback: "up" | "down" | null;
          sources?: MessageSource[];
          lowConfidenceThreshold?: number;
        }>;
        if (!rows.length) return;
        // Guard against a race where the user sent a message before the
        // restore fetch completed — in that case sendMessage flips
        // restoredRef.current to true and we abort.
        if (startedRef.current) return;
        setMessages([
          welcome,
          ...rows.map((m) => ({
            id: nanoid(),
            serverId: m.role === "assistant" ? m.id : undefined,
            role: m.role,
            content: m.content,
            feedback: m.feedback,
            sources: m.sources?.length ? m.sources : undefined,
            threshold: m.lowConfidenceThreshold,
          })),
        ]);
      } catch {
        /* offline / first-visit — silently keep the welcome bubble */
      } finally {
        restoredRef.current = true;
      }
    })();
  }, [bot, publicId, sessionId]);

  // Auto-scroll on new content. The full page scrolls the window; the
  // embedded widget scrolls its own message list.
  useEffect(() => {
    if (isEmbed) {
      if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    } else {
      window.scrollTo({ top: document.documentElement.scrollHeight });
    }
  }, [messages, streaming, isEmbed]);

  // -----------------------------------------------------------------
  // Send / regenerate.
  //
  // `regenerateFromUserMessage` lets the user re-roll the last bot
  // answer. We strip the trailing assistant bubble, then fire the
  // same request again with the prior user prompt.
  // -----------------------------------------------------------------
  const sendMessage = useCallback(
    async (userMessage: string, historyOverride?: ChatMessage[]) => {
      if (!userMessage.trim() || inFlightRef.current) return;
      inFlightRef.current = true;
      // Once the user starts a real conversation, prevent late session-restore
      // responses from clobbering the live thread.
      startedRef.current = true;
      restoredRef.current = true;
      setError(null);

      const newUserMsg: ChatMessage = {
        id: nanoid(),
        role: "user",
        content: userMessage,
      };

      // Snapshot history *before* adding the new bubble.
      const historySource = historyOverride ?? messages;
      const historyMsgs = historySource.filter((m) => !m.isWelcome).slice(-5);
      const history: ChatTurn[] = historyMsgs.map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const pendingId = nanoid();
      setMessages((prev) => [
        ...prev,
        newUserMsg,
        { id: pendingId, role: "assistant", content: "" },
      ]);
      setStreaming(true);

      const ac = new AbortController();
      abortRef.current = ac;
      let acc = "";
      let serverId: string | undefined;
      let receivedSources: MessageSource[] = [];
      let streamFailed = false;
      let aborted = false;

      try {
        const res = await fetch(`/api/public/bots/${publicId}/chat/stream`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          signal: ac.signal,
          body: JSON.stringify({ message: userMessage, sessionId, history }),
        });
        if (!res.ok || !res.body) {
          let description: string;
          if (res.status === 429) description = "This bot reached its monthly limit.";
          else {
            const body = (await res.json().catch(() => null)) as ApiErrorBody | null;
            description = body?.message || `Failed to send message (HTTP ${res.status}).`;
          }
          setError(description);
          toast({ variant: "destructive", title: "Couldn't send message", description });
          setMessages((prev) => prev.filter((m) => m.id !== pendingId));
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        readLoop: while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          let idx;
          while ((idx = buf.indexOf("\n\n")) !== -1) {
            const raw = buf.slice(0, idx);
            buf = buf.slice(idx + 2);
            if (!raw.startsWith("data: ")) continue;
            let evt: { type: string; [k: string]: unknown };
            try {
              evt = JSON.parse(raw.slice(6));
            } catch {
              continue;
            }
            if (evt.type === "meta") {
              serverId = evt.messageId as string;
              receivedSources = (evt.sources as MessageSource[]) || [];
              const threshold = evt.lowConfidenceThreshold as number | undefined;
              // Show what the search found before the answer starts.
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === pendingId ? { ...m, sources: receivedSources, threshold } : m,
                ),
              );
              const sid = evt.sessionId as string | undefined;
              if (sid && sid !== sessionId) setSessionId(sid);
            } else if (evt.type === "token") {
              acc += String(evt.text ?? "");
              setMessages((prev) =>
                prev.map((m) => (m.id === pendingId ? { ...m, content: acc } : m)),
              );
            } else if (evt.type === "error") {
              const description = String(evt.error ?? "Stream error");
              setError(description);
              toast({ variant: "destructive", title: "Couldn't send message", description });
              streamFailed = true;
              break readLoop;
            }
          }
        }

        setMessages((prev) =>
          prev.map((m) =>
            m.id === pendingId
              ? {
                  ...m,
                  content: acc || m.content || (aborted ? "_(stopped)_" : ""),
                  serverId: streamFailed ? undefined : serverId,
                  sources: receivedSources,
                  feedback: streamFailed ? undefined : null,
                }
              : m,
          ),
        );
      } catch (err) {
        if ((err as Error)?.name === "AbortError") {
          aborted = true;
          // Keep whatever tokens arrived so far + persist serverId so the
          // user can still rate the partial answer.
          setMessages((prev) =>
            prev.map((m) =>
              m.id === pendingId
                ? {
                    ...m,
                    content: acc ? `${acc}\n\n_(stopped)_` : "_(stopped)_",
                    serverId,
                    sources: receivedSources,
                    feedback: serverId ? null : undefined,
                  }
                : m,
            ),
          );
        } else {
          const description = err instanceof Error ? err.message : "Network error.";
          setError(description);
          toast({ variant: "destructive", title: "Couldn't send message", description });
          setMessages((prev) => prev.filter((m) => m.id !== pendingId));
        }
      } finally {
        setStreaming(false);
        inFlightRef.current = false;
        abortRef.current = null;
      }
    },
    [messages, publicId, sessionId, toast],
  );

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const value = input.trim();
    if (!value || streaming) return;
    setInput("");
    void sendMessage(value);
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const handleRegenerate = () => {
    // Find last user message and re-send.
    const lastUserIdx = [...messages].reverse().findIndex((m) => m.role === "user");
    if (lastUserIdx === -1) return;
    const idx = messages.length - 1 - lastUserIdx;
    const lastUser = messages[idx];
    // Trim everything strictly before the user message; pass that trimmed
    // snapshot explicitly so the new request doesn't include the answer
    // we're regenerating in its history.
    const trimmed = messages.slice(0, idx);
    setMessages(trimmed);
    void sendMessage(lastUser.content, trimmed);
  };

  // A fresh session id means the server has no history for it, so the
  // welcome bubble and starter questions come back.
  const handleNewChat = () => {
    if (!bot || streaming) return;
    setSessionId(nanoid(16));
    setMessages([welcomeFor(bot)]);
    setError(null);
    setActiveCite(null);
    setInput("");
    inputRef.current?.focus();
  };

  const handleStarter = (q: string) => {
    if (streaming) return;
    void sendMessage(q);
  };

  const handleCopyAnswer = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId((c) => (c === msg.id ? null : c)), 1500);
    } catch {
      toast({ title: "Couldn't copy", description: "Clipboard access denied." });
    }
  };

  const handleExport = () => {
    const lines: string[] = [
      `# Conversation with ${bot?.name ?? "bot"}`,
      `_Exported ${new Date().toLocaleString()}_`,
      "",
    ];
    for (const m of messages) {
      if (m.isWelcome) continue;
      lines.push(`### ${m.role === "user" ? "You" : bot?.name ?? "Assistant"}`);
      lines.push("");
      lines.push(m.content);
      lines.push("");
    }
    const blob = new Blob([lines.join("\n")], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const slug =
      (bot?.name || "conversation").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") ||
      "conversation";
    a.download = `${slug}-${format(new Date(), "yyyy-MM-dd")}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  /** Toggle a thumbs vote with optimistic update + rollback. */
  const handleFeedback = (msg: ChatMessage, value: "up" | "down") => {
    if (!msg.serverId) return;
    const previous = msg.feedback ?? null;
    const next = previous === value ? null : value;
    setMessages((prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, feedback: next } : m)),
    );
    feedbackMutation.mutate(
      { messageId: msg.serverId, data: { value: next, sessionId } },
      {
        onError: (err: ApiError<ApiErrorBody>) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === msg.id ? { ...m, feedback: previous } : m)),
          );
          toast({
            variant: "destructive",
            title: "Couldn't record your feedback",
            description: err.data?.message || "Please try again in a moment.",
          });
        },
      },
    );
  };

  const openSourceModal = async (s: MessageSource, answer: string) => {
    setOpenSource({ source: s, answer });
    setSourceDialogOpen(true);
    if (!s.chunkId) {
      // Older messages won't have chunkId — fall back to the snippet.
      setOpenSourceText({ loading: false, content: s.snippet });
      return;
    }
    setOpenSourceText({ loading: true });
    try {
      const r = await fetch(`/api/public/chunks/${encodeURIComponent(s.chunkId)}`);
      if (!r.ok) {
        setOpenSourceText({
          loading: false,
          error: r.status === 404 ? "Source no longer available." : "Failed to load source.",
        });
        return;
      }
      const data = (await r.json()) as { content: string };
      setOpenSourceText({ loading: false, content: data.content });
    } catch {
      setOpenSourceText({ loading: false, error: "Network error." });
    }
  };

  // Keyboard: ⌘/Ctrl+Enter submits, Esc stops streaming, ↑ in empty input
  // recalls the last user message.
  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      handleSubmit();
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
      return;
    }
    if (e.key === "Escape" && streaming) {
      e.preventDefault();
      handleStop();
      return;
    }
    if (e.key === "ArrowUp" && !input) {
      const last = [...messages].reverse().find((m) => m.role === "user");
      if (last) {
        e.preventDefault();
        setInput(last.content);
      }
    }
  };

  const citationsFor = (msg: ChatMessage): CitationHandlers | undefined => {
    const sources = msg.sources;
    if (!sources?.length) return undefined;
    return {
      count: sources.length,
      active: activeCite?.msgId === msg.id ? activeCite.n : null,
      onHover: (n) => setActiveCite(n === null ? null : { msgId: msg.id, n }),
      onOpen: (n) => void openSourceModal(sources[n - 1], msg.content),
    };
  };

  if (isLoadingBot) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-background">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (botError || !bot) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-background p-4">
        <Reveal className="max-w-md w-full">
          <Card className="w-full p-8 text-center flex flex-col items-center">
            <AlertCircle className="w-12 h-12 text-destructive mb-4" />
            <h2 className="text-2xl font-bold mb-2">Bot Not Found</h2>
            <p className="text-muted-foreground">
              The bot you are looking for does not exist or is no longer public.
            </p>
          </Card>
        </Reveal>
      </div>
    );
  }

  const hasRealConversation = messages.some((m) => !m.isWelcome);
  const lastBot = [...messages].reverse().find((m) => m.role === "assistant" && !m.isWelcome);
  const canRegenerate = !!lastBot && !streaming;

  return (
    <div
      className={cn(
        "flex flex-col bg-muted/20 print:bg-white",
        isEmbed ? "h-[100dvh]" : "chat-page min-h-[100dvh]",
      )}
    >
      {/* Header — hidden in embed mode */}
      {!isEmbed && (
        <header
          className="sticky top-0 z-10 flex flex-col px-4 py-3 sm:px-6 shadow-sm border-b bg-background print:hidden"
          style={{ borderTop: `4px solid ${accent}` }}
        >
          <Reveal className="max-w-3xl mx-auto w-full">
            <div className="flex items-center gap-3">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center text-white shadow-sm shrink-0"
                style={{ backgroundColor: accent }}
              >
                <Bot className="w-6 h-6" />
              </div>
              <div className="flex-1 min-w-0">
                <h1 className="font-bold text-lg leading-tight truncate">{bot.name}</h1>
                <p className="text-xs text-muted-foreground line-clamp-1">
                  {bot.description || "Answers from its documents"}
                </p>
              </div>
              {demoAnswers && (
                <Badge
                  variant="outline"
                  className="shrink-0 gap-1 border-amber-300 bg-amber-50 text-amber-900 text-[10px] dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                  title="No OpenAI key on this server: search matches keywords and answers quote the documents."
                  data-testid="demo-answers-badge"
                >
                  <FlaskConical className="w-3 h-3" />
                  Demo<span className="hidden sm:inline"> answers</span>
                </Badge>
              )}
              {hasRealConversation && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleExport}
                  className="text-xs h-8"
                  data-testid="export-conversation"
                >
                  <Download className="w-3.5 h-3.5 sm:mr-1.5" />
                  <span className="sr-only sm:not-sr-only">Export</span>
                </Button>
              )}
            </div>
          </Reveal>
        </header>
      )}

      {/* Chat Area */}
      <main
        className={cn(
          "flex-1 overflow-hidden flex flex-col relative w-full",
          isEmbed ? "" : "max-w-3xl mx-auto",
        )}
      >
        <div
          ref={scrollRef}
          className={cn(
            "flex-1 overflow-y-auto space-y-6",
            isEmbed ? "p-3 space-y-4" : "p-4 sm:p-6",
          )}
          data-testid="chat-scroll"
        >
          {messages.map((msg) => {
            const showActions =
              msg.role === "assistant" &&
              !msg.isWelcome &&
              msg.content.length > 0 &&
              !(streaming && msg.id === messages[messages.length - 1]?.id);
            return (
              <div
                key={msg.id}
                className={cn(
                  "flex gap-3 max-w-[90%] animate-in fade-in slide-in-from-bottom-2 duration-300",
                  msg.role === "user" ? "ml-auto flex-row-reverse" : "mr-auto",
                )}
              >
                {msg.role === "assistant" && (
                  <div
                    className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-1 text-white print:hidden"
                    style={{ backgroundColor: accent }}
                  >
                    <Bot className="w-4 h-4" />
                  </div>
                )}

                <div className="flex flex-col gap-1 min-w-0">
                  <div
                    className={cn(
                      "p-4 rounded-2xl",
                      msg.role === "user"
                        ? "bg-foreground text-background rounded-tr-sm"
                        : "bg-card border shadow-sm rounded-tl-sm print:border-0 print:shadow-none",
                    )}
                  >
                    {msg.role === "assistant" ? (
                      msg.content ? (
                        <ChatMarkdown content={msg.content} citations={citationsFor(msg)} />
                      ) : (
                        <span className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/50 animate-bounce" />
                            <span
                              className="w-1.5 h-1.5 rounded-full bg-muted-foreground/50 animate-bounce"
                              style={{ animationDelay: "150ms" }}
                            />
                            <span
                              className="w-1.5 h-1.5 rounded-full bg-muted-foreground/50 animate-bounce"
                              style={{ animationDelay: "300ms" }}
                            />
                          </span>
                          <span data-testid="pending-status">
                            {msg.sources ? "Writing the answer" : "Searching the documents"}
                          </span>
                        </span>
                      )
                    ) : (
                      <p className="whitespace-pre-wrap text-sm leading-relaxed">{msg.content}</p>
                    )}
                  </div>

                  {/* Action row — copy + feedback. Hidden during stream. */}
                  {showActions && (
                    <div
                      className="flex items-center gap-1 mt-1 ml-1 print:hidden"
                      data-testid={`actions-${msg.serverId ?? msg.id}`}
                    >
                      <button
                        type="button"
                        aria-label="Copy answer"
                        onClick={() => handleCopyAnswer(msg)}
                        className="h-7 w-7 inline-flex items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/60"
                        data-testid={`copy-answer-${msg.id}`}
                      >
                        {copiedId === msg.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      {msg.serverId && (
                        <>
                          <button
                            type="button"
                            aria-label="Mark this answer as helpful"
                            data-testid={`feedback-up-${msg.serverId}`}
                            onClick={() => handleFeedback(msg, "up")}
                            className={cn(
                              "h-7 w-7 inline-flex items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/60",
                              msg.feedback === "up" &&
                                "bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400",
                            )}
                          >
                            <ThumbsUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Mark this answer as unhelpful"
                            data-testid={`feedback-down-${msg.serverId}`}
                            onClick={() => handleFeedback(msg, "down")}
                            className={cn(
                              "h-7 w-7 inline-flex items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/60",
                              msg.feedback === "down" &&
                                "bg-rose-50 text-rose-600 dark:bg-rose-900/30 dark:text-rose-400",
                            )}
                          >
                            <ThumbsDown className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                      {msg.feedback && (
                        <span className="text-[10px] text-muted-foreground ml-1">
                          {msg.feedback === "up" ? "Marked helpful" : "Marked unhelpful"}
                        </span>
                      )}
                    </div>
                  )}

                  {/* What the search found, with scores against the cutoff */}
                  {msg.sources && msg.sources.length > 0 && (
                    <RetrievalPanel
                      sources={msg.sources}
                      threshold={msg.threshold}
                      highlighted={activeCite?.msgId === msg.id ? activeCite.n : null}
                      onHighlight={(n) => setActiveCite(n === null ? null : { msgId: msg.id, n })}
                      onOpen={(source) => void openSourceModal(source, msg.content)}
                      idPrefix={`retrieval-${msg.id}`}
                    />
                  )}
                </div>
              </div>
            );
          })}

          {/* Stop / Regenerate row, between scroll and input */}
          {(streaming || canRegenerate) && (
            <div className="flex justify-center print:hidden">
              {streaming ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleStop}
                  className="gap-1.5 h-8 text-xs"
                  data-testid="stop-streaming"
                >
                  <StopCircle className="w-3.5 h-3.5" /> Stop
                </Button>
              ) : (
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleRegenerate}
                    className="gap-1.5 h-8 text-xs"
                    data-testid="regenerate"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Regenerate
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleNewChat}
                    className="gap-1.5 h-8 text-xs"
                    data-testid="new-chat"
                  >
                    <SquarePen className="w-3.5 h-3.5" /> New chat
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Input Area */}
        <div
          className={cn(
            "bg-background border-t mt-auto print:hidden",
            "sticky bottom-0",
            isEmbed ? "p-3" : "p-4 sm:p-6",
          )}
        >
          {/* Starter questions — only when there's no real conversation yet. */}
          {!hasRealConversation && bot.starterQuestions && bot.starterQuestions.length > 0 && (
            <div
              className="flex flex-wrap gap-2 mb-3"
              data-testid="starter-questions"
            >
              <span className="text-[10px] uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1 mr-1">
                <Sparkles className="w-3 h-3" /> Try asking
              </span>
              {bot.starterQuestions.slice(0, 4).map((q, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => handleStarter(q)}
                  className="text-xs px-3 py-1.5 rounded-full border bg-card hover:bg-muted/60 transition-colors"
                  data-testid={`starter-${i}`}
                  disabled={streaming}
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          {error && (
            <Alert variant="destructive" className="mb-3 py-2">
              <AlertCircle className="w-4 h-4" />
              <AlertDescription className="text-xs ml-2">{error}</AlertDescription>
            </Alert>
          )}

          <form onSubmit={handleSubmit} className="relative flex items-end gap-2">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKey}
              placeholder={isMobile ? "Ask a question" : "Ask anything... (Enter to send, ⇧Enter for newline)"}
              rows={1}
              className={cn(
                "flex-1 resize-none rounded-2xl border bg-card shadow-sm",
                "px-4 py-3 pr-14 text-base",
                "min-h-[48px] max-h-40",
                "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                "placeholder:text-muted-foreground",
              )}
              style={{ "--tw-ring-color": accent } as React.CSSProperties}
              disabled={streaming}
              data-testid="chat-input"
            />
            <Button
              type="submit"
              size="icon"
              className="absolute right-2 bottom-2 rounded-xl w-9 h-9 transition-transform active:scale-95"
              style={{ backgroundColor: accent }}
              disabled={!input.trim() || streaming}
              data-testid="chat-send"
            >
              <Send className="w-4 h-4" />
              <span className="sr-only">Send</span>
            </Button>
          </form>
          <div className="text-center mt-2">
            <a
              href={`${window.location.origin}${basePath || "/"}`}
              target={isEmbed ? "_blank" : undefined}
              rel={isEmbed ? "noopener noreferrer" : undefined}
              className="text-[10px] text-muted-foreground hover:text-foreground transition-colors inline-flex items-center gap-1"
            >
              Powered by Cited Docs Chatbot
            </a>
          </div>
        </div>
      </main>

      {/* Source detail modal */}
      <Dialog open={sourceDialogOpen} onOpenChange={setSourceDialogOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="truncate pr-6" data-testid="source-modal-title">
              {openSource?.source.title}
            </DialogTitle>
            <DialogDescription>
              The full passage the search returned
              {openSource ? ` (score ${openSource.source.score.toFixed(2)})` : ""}. Sentences the
              answer quotes are highlighted.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[60vh] overflow-y-auto rounded-md border bg-muted/20 p-4 text-sm leading-relaxed whitespace-pre-wrap">
            {openSourceText.loading ? (
              <div className="flex items-center justify-center py-8 text-muted-foreground">
                <Loader2 className="w-4 h-4 animate-spin mr-2" /> Loading…
              </div>
            ) : openSourceText.error ? (
              <Alert variant="destructive">
                <AlertCircle className="w-4 h-4" />
                <AlertDescription>{openSourceText.error}</AlertDescription>
              </Alert>
            ) : openSourceText.content ? (
              <HighlightedPassage
                content={openSourceText.content}
                answer={openSource?.answer ?? ""}
              />
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * Shows a chunk with every sentence that appears word for word in the
 * answer marked, and scrolls the first one into view.
 */
function HighlightedPassage({ content, answer }: { content: string; answer: string }) {
  const firstMark = useRef<HTMLElement>(null);
  const quoted = content
    // Same sentence rule as the server's quoted answers (lib/openai.ts).
    .split(/(?<=[.!?])\s+(?=[^\p{Ll}])|\n+/u)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.split(/\s+/).length >= 5 && answer.includes(sentence));

  useEffect(() => {
    firstMark.current?.scrollIntoView({ block: "center" });
  }, [content]);

  if (quoted.length === 0) return <>{content}</>;
  const escaped = quoted.map((q) => q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const parts = content.split(new RegExp(`(${escaped.join("|")})`));
  let marked = 0;
  return (
    <>
      {parts.map((part, i) =>
        quoted.includes(part) ? (
          <mark
            key={i}
            ref={marked++ === 0 ? firstMark : undefined}
            className="rounded-sm bg-amber-200/70 px-0.5 text-foreground dark:bg-amber-500/30"
          >
            {part}
          </mark>
        ) : (
          part
        ),
      )}
    </>
  );
}
