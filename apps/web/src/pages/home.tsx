import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { motion, useReducedMotion, type Variants } from "framer-motion";
import { useAuth } from "@/lib/auth";
import { Logo } from "@/components/logo";
import {
  ArrowRight,
  Bot,
  FileText,
  Share2,
  Sparkles,
  Zap,
  ShieldCheck,
  Layers,
  Globe2,
  ListChecks,
  Server,
  Check,
  Loader2,
} from "lucide-react";

// ---------------------------------------------------------------------------
// Animation primitives
// ---------------------------------------------------------------------------

const ease = [0.2, 0.8, 0.2, 1] as const;

const fadeUp: Variants = {
  hidden: { opacity: 0, y: 24 },
  show: { opacity: 1, y: 0, transition: { duration: 0.7, ease } },
};

const fadeUpScale: Variants = {
  hidden: { opacity: 0, y: 16, scale: 0.985 },
  show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.65, ease } },
};

const stagger: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.08, delayChildren: 0.05 } },
};

function Reveal({
  children,
  className,
  variants = fadeUp,
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  variants?: Variants;
  delay?: number;
}) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      variants={variants}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, margin: "-80px" }}
      transition={{ delay }}
    >
      {children}
    </motion.div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function Home() {
  return (
    <div className="landing-dark min-h-[100dvh] flex flex-col relative overflow-x-clip">
      {/* Subtle grid backdrop visible behind the hero */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[680px] landing-grid-bg" />

      <LandingNav />

      <main className="flex-1 relative">
        <Hero />
        <HowItWorks />
        <BentoFeatures />
        <CtaBand />
      </main>

      <SiteFooter />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------

function LandingNav() {
  const isLocal = useAuth().mode === "local";
  return (
    <header className="sticky top-4 z-50 px-4">
      <div className="max-w-6xl mx-auto">
        <div className="glass-panel rounded-full pl-4 sm:pl-5 pr-2 sm:pr-3 h-14 flex items-center justify-between gap-3 shadow-[0_8px_30px_rgba(0,0,0,0.35)]">
          <Link href="/" className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <div className="relative">
              <Logo className="w-7 h-7 text-teal-400" />
              <div className="absolute inset-0 blur-md bg-teal-400/40 -z-10" />
            </div>
            <span className="font-bold text-[15px] sm:text-[17px] tracking-tight text-white whitespace-nowrap">Cited Docs Chatbot</span>
          </Link>

          <nav className="hidden md:flex items-center gap-8 text-sm text-zinc-400">
            <a href="#how" className="hover:text-white transition-colors">How it works</a>
            <a href="#features" className="hover:text-white transition-colors">Features</a>
          </nav>

          {isLocal ? (
            <Link href="/dashboard" className="btn-cta !px-4 !py-2 text-sm whitespace-nowrap">
              Open <span className="hidden sm:inline">the app</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/sign-in"
                className="hidden sm:inline-flex text-sm font-medium text-zinc-300 hover:text-white px-3 py-2 transition-colors"
              >
                Log in
              </Link>
              <Link href="/sign-up" className="btn-cta !px-4 !py-2 text-sm whitespace-nowrap">
                Sign up
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

// ---------------------------------------------------------------------------
// Hero
// ---------------------------------------------------------------------------

function Hero() {
  const reduce = useReducedMotion();
  // When the user prefers reduced motion, render everything statically (no entry animations).
  const initial = reduce ? false : { opacity: 0, y: 16 };
  const animate = reduce ? undefined : { opacity: 1, y: 0 };
  const heroInitial = reduce ? false : { opacity: 0, y: 24 };
  const mockInitial = reduce ? false : { opacity: 0, y: 40, scale: 0.97 };
  const mockAnimate = reduce ? undefined : { opacity: 1, y: 0, scale: 1 };

  return (
    <section className="relative pt-24 md:pt-32 pb-28 md:pb-40 px-4">
      <div className="landing-mesh" />

      <div className="relative max-w-5xl mx-auto text-center">
        <motion.h1
          initial={heroInitial}
          animate={animate}
          transition={{ duration: 0.85, ease }}
          className="font-extrabold tracking-[-0.04em] leading-[0.95] text-white text-[clamp(2.6rem,7.5vw,5.75rem)]"
        >
          A chatbot that answers{" "}
          <br className="hidden md:block" />
          from <span className="text-gradient-brand">your documents</span>
        </motion.h1>

        <motion.p
          initial={initial}
          animate={animate}
          transition={{ duration: 0.85, ease, delay: 0.12 }}
          className="mt-7 mx-auto max-w-2xl text-lg md:text-xl text-zinc-400 leading-relaxed"
        >
          Add handbooks, FAQs or notes and get a bot you can share. Each answer
          cites the passages it used, and the questions it couldn't answer go on
          a list, so you know which document to write next.
        </motion.p>

        <motion.div
          initial={initial}
          animate={animate}
          transition={{ duration: 0.85, ease, delay: 0.22 }}
          className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-3"
        >
          <Link href="/sign-up" className="btn-cta">
            Create your first bot
            <ArrowRight className="w-4 h-4" />
          </Link>
          <a href="#how" className="btn-ghost-cta">
            See how it works
          </a>
        </motion.div>

        <motion.div
          initial={reduce ? false : { opacity: 0, y: 8 }}
          animate={animate}
          transition={{ duration: 0.85, ease, delay: 0.3 }}
          className="mt-5 flex flex-wrap justify-center gap-x-6 gap-y-2 text-xs text-zinc-500"
        >
          <span className="inline-flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-teal-400" /> Free plan, no card needed</span>
          <span className="inline-flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-teal-400" /> Sources under every answer</span>
          <span className="inline-flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-teal-400" /> A public link for each bot</span>
        </motion.div>

        {/* Hero device mock */}
        <motion.div
          initial={mockInitial}
          animate={mockAnimate}
          transition={{ duration: 1, ease, delay: 0.35 }}
          className="relative mt-20"
        >
          <div className="absolute -inset-x-10 -inset-y-6 -z-10 bg-gradient-to-b from-teal-500/20 via-indigo-500/10 to-transparent blur-3xl rounded-[40px]" />
          <HeroChatLive />
        </motion.div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Live demo bot. Calls the backend's lazily seeded demo knowledge base so
// visitors can ask the app about itself before signing up.
// ---------------------------------------------------------------------------

type DemoBotMeta = {
  publicId: string;
  welcomeMessage: string;
  accentColor: string;
  name: string;
};

type DemoSource = { n: number; title: string; score: number; chunkId: string };

type DemoMessage =
  | { id: string; role: "user"; content: string }
  | {
      id: string;
      role: "bot";
      content: string;
      /** Only the passages the answer cites, numbered as in the answer. */
      sources?: DemoSource[];
      pending?: boolean;
    };

/** Same pattern the chat page uses: [n], but not a markdown link [n](...). */
const CITATION = /\[(\d{1,2})\](?!\()/g;

function citedNumbers(text: string): Set<number> {
  return new Set([...text.matchAll(CITATION)].map((m) => Number(m[1])));
}

const SUGGESTED_QUESTIONS = [
  "What is Cited Docs Chatbot?",
  "What do the plans include?",
  "Can I upload PDFs?",
];

function HeroChatLive() {
  const [meta, setMeta] = useState<DemoBotMeta | null>(null);
  const [metaError, setMetaError] = useState(false);
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<DemoMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  // Sync in-flight lock so a double-click submit can't start two streams.
  const inFlightRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const [passage, setPassage] = useState<{
    messageId: string;
    n: number;
    text: string | null;
  } | null>(null);

  const togglePassage = async (messageId: string, source: DemoSource) => {
    if (passage?.messageId === messageId && passage.n === source.n) {
      setPassage(null);
      return;
    }
    setPassage({ messageId, n: source.n, text: null });
    let text = "This passage couldn't be loaded. Try again in a moment.";
    try {
      const r = await fetch(`/api/public/chunks/${encodeURIComponent(source.chunkId)}`);
      if (r.ok) text = ((await r.json()) as { content: string }).content;
    } catch {
      // Keep the message above.
    }
    setPassage((p) => (p?.messageId === messageId && p.n === source.n ? { ...p, text } : p));
  };

  // Fetch the demo bot metadata on mount. If it fails (the API is down, say)
  // the panel says so instead of sitting on a spinner.
  useEffect(() => {
    let alive = true;
    fetch("/api/public/demo-bot", { credentials: "include" })
      .then(async (r) => (r.ok ? ((await r.json()) as DemoBotMeta) : null))
      .then((m) => {
        if (!alive) return;
        if (!m) {
          setMetaError(true);
          return;
        }
        setMeta(m);
        setMessages([
          { id: "welcome", role: "bot", content: m.welcomeMessage },
        ]);
      })
      .catch(() => alive && setMetaError(true));
    return () => {
      alive = false;
    };
  }, []);

  // Scroll-to-bottom on new message.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages.length, busy]);

  const send = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || busy || !meta || inFlightRef.current) return;
    inFlightRef.current = true;
    const userId = `u-${Date.now()}`;
    const pendingId = `b-${Date.now()}`;
    setMessages((m) => [
      ...m,
      { id: userId, role: "user", content: trimmed },
      { id: pendingId, role: "bot", content: "", pending: true },
    ]);
    setInput("");
    setBusy(true);
    try {
      const res = await fetch(`/api/public/bots/${meta.publicId}/chat/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ message: trimmed, sessionId }),
      });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);

      // Parse the SSE stream: events are `data: <json>\n\n` separated.
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let acc = "";
      let started = false;
      let receivedSources: DemoSource[] = [];
      while (true) {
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
            const sid = evt.sessionId as string | undefined;
            if (!sessionId && sid) setSessionId(sid);
            const sources = (evt.sources as Array<Omit<DemoSource, "n">>) || [];
            receivedSources = sources.map((src, i) => ({ ...src, n: i + 1 }));
          } else if (evt.type === "token") {
            acc += String(evt.text ?? "");
            if (!started) {
              started = true;
              setMessages((m) =>
                m.map((msg) =>
                  msg.id === pendingId
                    ? { id: pendingId, role: "bot", content: acc }
                    : msg,
                ),
              );
            } else {
              setMessages((m) =>
                m.map((msg) =>
                  msg.id === pendingId
                    ? { ...msg, content: acc }
                    : msg,
                ),
              );
            }
          } else if (evt.type === "error") {
            throw new Error(String(evt.error ?? "stream error"));
          }
          // "done" event simply closes the stream.
        }
      }

      // Final message with the cited passages attached. The rest were
      // searched but not used, so they are left out.
      const cited = citedNumbers(acc);
      setMessages((m) =>
        m.map((msg) =>
          msg.id === pendingId
            ? {
                id: pendingId,
                role: "bot",
                content: acc || "(no reply)",
                sources: receivedSources.filter((src) => cited.has(src.n)),
              }
            : msg,
        ),
      );
    } catch {
      setMessages((m) =>
        m.map((msg) =>
          msg.id === pendingId
            ? {
                id: pendingId,
                role: "bot",
                content:
                  "The demo bot couldn't answer that just now. Try again in a moment.",
              }
            : msg,
        ),
      );
    } finally {
      setBusy(false);
      inFlightRef.current = false;
    }
  };

  return (
    <div className="glass-panel rounded-2xl shadow-[0_50px_120px_-20px_rgba(20,184,166,0.25)] overflow-hidden text-left">
      {/* window chrome */}
      <div className="h-9 px-4 flex items-center gap-1.5 border-b border-white/5 bg-white/[0.02]">
        <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
        <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
        <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
        <span className="ml-3 text-[11px] text-zinc-500 font-mono">
          /chat/{meta?.publicId ?? "loading…"}
        </span>
        <span className="ml-auto inline-flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-teal-300/90">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full rounded-full bg-teal-400 opacity-75 animate-ping" />
            <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-teal-400" />
          </span>
          Live demo
        </span>
      </div>

      <div className="grid md:grid-cols-[260px_1fr]">
        {/* sidebar */}
        <div className="hidden md:flex flex-col gap-3 p-5 border-r border-white/5 bg-black/30 min-h-[420px]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-teal-400 to-indigo-500 grid place-items-center">
              <Bot className="w-4 h-4 text-zinc-900" />
            </div>
            <div className="min-w-0">
              <p className="text-sm text-white font-semibold leading-snug">
                {meta?.name ?? "Live demo"}
              </p>
              <p className="text-[11px] text-zinc-500 mt-1">Answers from 6 help pages about this app</p>
            </div>
          </div>
          <p className="text-[11px] text-zinc-500 mt-3 leading-relaxed">
            Try one of these:
          </p>
          <div className="space-y-1.5">
            {SUGGESTED_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => send(q)}
                disabled={busy || !meta}
                className="w-full text-left text-xs px-2.5 py-2 rounded-md text-zinc-400 hover:text-white hover:bg-white/[0.04] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        {/* chat */}
        <div className="flex flex-col min-h-[420px] max-h-[520px]">
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-5 md:p-7 space-y-5">
            {messages.length === 0 && (
              <div className="text-zinc-500 text-sm">
                {metaError
                  ? "The live demo didn't load. Refresh the page to try again."
                  : "Loading the demo bot…"}
              </div>
            )}
            {messages.map((m) =>
              m.role === "user" ? (
                <ChatBubble key={m.id} role="user">{m.content}</ChatBubble>
              ) : (
                <ChatBubble key={m.id} role="bot">
                  {m.pending ? (
                    <span className="inline-flex items-center gap-2 text-zinc-400">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Searching the help pages…
                    </span>
                  ) : (
                    <>
                      <AnswerText
                        content={m.content}
                        sources={m.sources}
                        activeN={passage?.messageId === m.id ? passage.n : null}
                        onOpen={(src) => void togglePassage(m.id, src)}
                      />
                      {m.sources && m.sources.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {m.sources.map((src) => (
                            <SourcePill
                              key={src.n}
                              active={passage?.messageId === m.id && passage.n === src.n}
                              onClick={() => void togglePassage(m.id, src)}
                            >
                              [{src.n}] {src.title} · {src.score.toFixed(2)}
                            </SourcePill>
                          ))}
                        </div>
                      )}
                      {passage?.messageId === m.id && (
                        <motion.blockquote
                          key={passage.n}
                          initial={reduce ? false : { opacity: 0, y: -4 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.18, ease }}
                          className="mt-3 border-l-2 border-teal-400/60 pl-3 text-xs leading-relaxed text-zinc-300 whitespace-pre-wrap"
                        >
                          {passage.text !== null ? (
                            <QuotedPassage content={passage.text} answer={m.content} />
                          ) : (
                            <span className="inline-flex items-center gap-2 text-zinc-500">
                              <Loader2 className="w-3 h-3 animate-spin" /> Loading the passage…
                            </span>
                          )}
                        </motion.blockquote>
                      )}
                    </>
                  )}
                </ChatBubble>
              ),
            )}
          </div>

          {/* The sidebar with these is hidden on phones. */}
          {!messages.some((m) => m.role === "user") && (
            <div className="md:hidden flex flex-wrap gap-1.5 px-4 pb-3">
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => send(q)}
                  disabled={busy || !meta}
                  className="text-xs px-3 py-1.5 rounded-full border border-white/10 text-zinc-300 active:bg-white/[0.06] disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          <form
            className="border-t border-white/5 p-4 flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={busy || !meta}
              placeholder={meta ? "Ask about this app" : "Loading…"}
              className="flex-1 glass-panel rounded-full px-4 py-2.5 text-sm text-zinc-200 placeholder:text-zinc-500 outline-none focus:ring-2 focus:ring-teal-400/40 disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={busy || !meta || !input.trim()}
              className="w-10 h-10 rounded-full bg-teal-400 text-zinc-900 grid place-items-center shadow-lg shadow-teal-500/30 disabled:opacity-50 disabled:cursor-not-allowed hover:scale-105 transition-transform"
              aria-label="Send"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ArrowRight className="w-4 h-4" />
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

function ChatBubble({ role, children }: { role: "user" | "bot"; children: React.ReactNode }) {
  if (role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%] rounded-2xl rounded-tr-sm bg-white/[0.06] border border-white/[0.08] px-4 py-2.5 text-sm text-zinc-200">
          {children}
        </div>
      </div>
    );
  }
  return (
    <div className="flex gap-3">
      <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-teal-400 to-indigo-500 grid place-items-center shrink-0">
        <Bot className="w-4 h-4 text-zinc-900" />
      </div>
      <div className="max-w-[85%] rounded-2xl rounded-tl-sm bg-black/40 border border-white/[0.06] px-4 py-3 text-sm text-zinc-200 leading-relaxed">
        {children}
      </div>
    </div>
  );
}

function SourcePill({
  children,
  active,
  onClick,
}: {
  children: React.ReactNode;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={active}
      className={`inline-flex items-center gap-1.5 text-[11px] font-mono px-2 py-0.5 rounded-md border transition-colors ${
        active
          ? "bg-teal-400/20 border-teal-300/60 text-teal-100"
          : "bg-teal-500/10 border-teal-400/20 text-teal-300 hover:bg-teal-500/20"
      }`}
    >
      <FileText className="w-3 h-3" /> {children}
    </button>
  );
}

/** A passage with the sentences the answer quotes word for word marked. */
function QuotedPassage({ content, answer }: { content: string; answer: string }) {
  // Same sentence rule as the server's quoted answers (lib/openai.ts).
  const sentences = content.split(/((?<=[.!?])\s+(?=[^\p{Ll}])|\n+)/u);
  return (
    <>
      {sentences.map((part, i) =>
        part.trim().split(/\s+/).length >= 5 && answer.includes(part.trim()) ? (
          <mark key={i} className="rounded-sm bg-teal-400/25 px-0.5 text-teal-50">
            {part}
          </mark>
        ) : (
          part
        ),
      )}
    </>
  );
}

/** The answer with each [n] it cites turned into a button that opens passage n. */
function AnswerText({
  content,
  sources,
  activeN,
  onOpen,
}: {
  content: string;
  sources?: DemoSource[];
  activeN: number | null;
  onOpen: (source: DemoSource) => void;
}) {
  const parts = content.split(/(\[\d{1,2}\](?!\())/);
  return (
    <span className="whitespace-pre-wrap">
      {parts.map((part, i) => {
        const source = sources?.find((src) => `[${src.n}]` === part);
        if (!source) return part;
        return (
          <button
            key={i}
            type="button"
            onClick={() => onOpen(source)}
            aria-label={`Show passage ${source.n}`}
            className={`mx-0.5 inline-flex h-[1.15rem] min-w-[1.15rem] items-center justify-center rounded px-1 align-middle text-[10px] font-mono font-semibold transition-colors ${
              activeN === source.n
                ? "bg-teal-300 text-zinc-900"
                : "bg-teal-500/20 text-teal-200 hover:bg-teal-500/35"
            }`}
          >
            {source.n}
          </button>
        );
      })}
    </span>
  );
}

// ---------------------------------------------------------------------------
// How it works (3-step)
// ---------------------------------------------------------------------------

function HowItWorks() {
  const steps = [
    {
      icon: FileText,
      title: "Add your documents",
      body: "Upload .txt or .pdf files, paste text, or give the address of one web page. Handbooks, transcripts and FAQs all work.",
      color: "from-teal-400 to-emerald-500",
    },
    {
      icon: Bot,
      title: "Set up the bot",
      body: "Give it a name, a welcome message and instructions for how to answer. Pick an accent color for its chat page.",
      color: "from-indigo-400 to-violet-500",
    },
    {
      icon: Share2,
      title: "Share the link",
      body: "Each bot gets a public chat page, plus a script tag that adds a chat bubble to your own site.",
      color: "from-fuchsia-400 to-rose-500",
    },
  ];

  return (
    <section id="how" className="relative px-4 py-28 md:py-36">
      <div className="max-w-6xl mx-auto">
        <Reveal className="text-center max-w-2xl mx-auto mb-16">
          <span className="eyebrow"><Zap className="w-3.5 h-3.5" /> How it works</span>
          <h2 className="mt-5 text-4xl md:text-5xl font-bold tracking-tight text-white leading-[1.05]">
            Three steps to a bot
            <span className="block text-zinc-500">you can share.</span>
          </h2>
        </Reveal>

        <motion.div
          variants={stagger}
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, margin: "-80px" }}
          className="grid md:grid-cols-3 gap-6"
        >
          {steps.map((s, i) => (
            <motion.div key={s.title} variants={fadeUpScale} className="glass-card rounded-2xl p-7 group">
              <div className={`w-11 h-11 rounded-xl bg-gradient-to-br ${s.color} grid place-items-center text-zinc-900 shadow-lg`}>
                <s.icon className="w-5 h-5" />
              </div>
              <div className="mt-6 flex items-center gap-2 text-xs font-mono text-zinc-500">
                STEP {String(i + 1).padStart(2, "0")}
              </div>
              <h3 className="mt-2 text-xl font-semibold text-white tracking-tight">{s.title}</h3>
              <p className="mt-2 text-zinc-400 leading-relaxed">{s.body}</p>
            </motion.div>
          ))}
        </motion.div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Bento features
// ---------------------------------------------------------------------------

function BentoFeatures() {
  return (
    <section id="features" className="relative px-4 py-28 md:py-36">
      <div className="absolute inset-0 landing-mesh-2 pointer-events-none" />
      <div className="relative max-w-6xl mx-auto">
        <Reveal className="max-w-3xl mb-16">
          <span className="eyebrow"><Layers className="w-3.5 h-3.5" /> What you get</span>
          <h2 className="mt-5 text-4xl md:text-5xl font-bold tracking-tight text-white leading-[1.05]">
            Answers you can check
            <span className="block text-zinc-500">and a list of what it missed.</span>
          </h2>
        </Reveal>

        <motion.div
          variants={stagger}
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, margin: "-80px" }}
          className="grid grid-cols-1 md:grid-cols-6 auto-rows-[minmax(180px,auto)] gap-5"
        >
          <motion.div variants={fadeUpScale} className="glass-card rounded-3xl p-7 md:col-span-4 md:row-span-2 relative overflow-hidden">
            <div className="absolute -right-20 -top-20 w-72 h-72 rounded-full bg-teal-500/15 blur-3xl" />
            <ShieldCheck className="w-6 h-6 text-teal-300" />
            <h3 className="mt-5 text-2xl font-semibold tracking-tight text-white">
              Every answer shows its sources
            </h3>
            <p className="mt-2 text-zinc-400 max-w-md">
              Each document is split into passages, and each passage gets an
              embedding: a list of numbers that captures what it is about. A
              question is matched to the closest passages, and the answer cites
              the ones it used, with a score for how close each match was.
            </p>

            <div className="mt-7 space-y-3">
              <div className="glass-panel rounded-xl p-3.5 flex items-start gap-3">
                <div className="w-8 h-8 rounded-md bg-teal-400/15 text-teal-300 grid place-items-center shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-mono text-zinc-500">[1] Travel and expense policy</p>
                  <p className="text-sm text-zinc-300 truncate">"The hotel limit is $180 per night in most cities…"</p>
                </div>
                <span className="text-[10px] font-mono text-teal-300 ml-auto">0.62</span>
              </div>
              <div className="glass-panel rounded-xl p-3.5 flex items-start gap-3 opacity-60">
                <div className="w-8 h-8 rounded-md bg-indigo-400/15 text-indigo-300 grid place-items-center shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-mono text-zinc-500">New starter guide · under the 0.50 cutoff, not cited</p>
                  <p className="text-sm text-zinc-300 truncate">"Before your first day. Your manager sends a calendar invite…"</p>
                </div>
                <span className="text-[10px] font-mono text-zinc-500 ml-auto">0.21</span>
              </div>
            </div>
          </motion.div>

          <motion.div variants={fadeUpScale} className="glass-card rounded-3xl p-7 md:col-span-2">
            <Globe2 className="w-6 h-6 text-indigo-300" />
            <h3 className="mt-5 text-xl font-semibold tracking-tight text-white">
              A public chat page
            </h3>
            <p className="mt-2 text-zinc-400 text-sm">
              Turn on sharing and anyone with the link can ask questions.
              Visitors don't need an account.
            </p>
          </motion.div>

          <motion.div variants={fadeUpScale} className="glass-card rounded-3xl p-7 md:col-span-2">
            <Sparkles className="w-6 h-6 text-fuchsia-300" />
            <h3 className="mt-5 text-xl font-semibold tracking-tight text-white">
              Your instructions and colors
            </h3>
            <p className="mt-2 text-zinc-400 text-sm">
              Write the rules the bot follows and how it should sound. Pick an
              accent color for the chat page and the bubble.
            </p>
            <div className="mt-5 flex gap-2">
              {["#0f766e", "#1d4ed8", "#a855f7", "#f59e0b", "#e11d48"].map((c) => (
                <span
                  key={c}
                  className="w-6 h-6 rounded-full ring-2 ring-white/10"
                  style={{ background: c }}
                />
              ))}
            </div>
          </motion.div>

          <motion.div variants={fadeUpScale} className="glass-card rounded-3xl p-7 md:col-span-3">
            <ListChecks className="w-6 h-6 text-emerald-300" />
            <h3 className="mt-5 text-xl font-semibold tracking-tight text-white">
              A list of what it missed
            </h3>
            <p className="mt-2 text-zinc-400 text-sm">
              Questions whose best match scored under the cutoff, and answers a
              reader marked unhelpful, are collected in Analytics. Add a document
              that covers one and the next person who asks gets a cited answer.
            </p>
          </motion.div>

          <motion.div variants={fadeUpScale} className="glass-card rounded-3xl p-7 md:col-span-3">
            <Server className="w-6 h-6 text-amber-300" />
            <h3 className="mt-5 text-xl font-semibold tracking-tight text-white">
              What it runs on
            </h3>
            <ul className="mt-3 space-y-2 text-zinc-400 text-sm">
              {[
                "OpenAI text-embedding-3-small for search, GPT-4o-mini for answers",
                "Postgres with pgvector, or an in-memory Postgres when no database is set",
                "Optional Stripe billing for the Pro plan",
              ].map((t) => (
                <li key={t} className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-teal-300 mt-0.5 shrink-0" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Final CTA band
// ---------------------------------------------------------------------------

function CtaBand() {
  const isLocal = useAuth().mode === "local";
  return (
    <section className="relative px-4 pb-32">
      <div className="max-w-5xl mx-auto">
        <Reveal variants={fadeUpScale}>
          <div className="relative rounded-3xl overflow-hidden p-12 md:p-16 text-center glass-card">
            <div className="landing-mesh" />
            <div className="relative">
              <h2 className="text-4xl md:text-6xl font-extrabold tracking-[-0.03em] text-white leading-[0.98]">
                Try it on
                <br />
                <span className="text-gradient-brand">your own documents</span>
              </h2>
              <p className="mt-6 text-zinc-400 max-w-xl mx-auto text-lg">
                Add a document and ask it a question. The free plan needs no
                card.
              </p>
              <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-3">
                <Link href="/sign-up" className="btn-cta">
                  Create your first bot
                  <ArrowRight className="w-4 h-4" />
                </Link>
                {!isLocal && (
                  <Link href="/sign-in" className="btn-ghost-cta">
                    Log in
                  </Link>
                )}
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Footer
// ---------------------------------------------------------------------------

function SiteFooter() {
  return (
    <footer className="relative border-t border-white/5 px-4 py-10">
      <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <Logo className="w-6 h-6 text-teal-400" />
          <span className="text-zinc-400 text-sm">
            © {new Date().getFullYear()} Cited Docs Chatbot
          </span>
        </div>
      </div>
    </footer>
  );
}
