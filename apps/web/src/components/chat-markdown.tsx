import { createContext, useContext, useState, useMemo, type ComponentProps, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import { Check, Copy } from "lucide-react";
import "highlight.js/styles/github-dark.css";
import { cn } from "@/lib/utils";

/**
 * Renders an assistant message as Markdown with GitHub-flavoured syntax
 * highlighting. We intentionally allow only safe markdown — no raw HTML —
 * so a malicious bot answer can't inject scripts. (react-markdown drops
 * raw HTML by default; we keep that behaviour.)
 */
export function ChatMarkdown({
  content,
  citations,
}: {
  content: string;
  citations?: CitationHandlers;
}) {
  const count = citations?.count ?? 0;
  // Memoise: every streamed token re-renders the bubble, and tokenising +
  // syntax-highlighting a long answer is non-trivial. Citation state lives
  // in context so hovering a chip doesn't re-render (and remount) the tree.
  const tree = useMemo(
    () => (
      <div
        className={cn(
          "prose prose-sm dark:prose-invert max-w-none",
          "prose-p:my-2 prose-p:leading-relaxed",
          "prose-ul:my-2 prose-ol:my-2 prose-li:my-0.5",
          "prose-headings:font-semibold prose-headings:mt-4 prose-headings:mb-2",
          "prose-pre:my-2 prose-pre:bg-zinc-900 prose-pre:text-zinc-100",
          "prose-pre:rounded-lg prose-pre:p-0",
          "prose-code:before:content-none prose-code:after:content-none",
          "prose-a:text-primary prose-a:underline-offset-2",
          "prose-blockquote:border-l-2 prose-blockquote:pl-3 prose-blockquote:italic",
          "prose-table:text-xs",
        )}
      >
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          rehypePlugins={[[rehypeHighlight, { detect: true, ignoreMissing: true }]]}
          components={{
            pre: PreWithCopy,
            a: LinkOrCitation,
            // Inline `code` shouldn't be styled like a block.
            code({ className, children, ...props }) {
              const isBlock = /language-/.test(className ?? "");
              if (isBlock) {
                return (
                  <code className={className} {...props}>
                    {children}
                  </code>
                );
              }
              return (
                <code
                  className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.85em]"
                  {...props}
                >
                  {children}
                </code>
              );
            },
          }}
        >
          {count > 0 ? linkCitations(content, count) : content}
        </ReactMarkdown>
      </div>
    ),
    [content, count],
  );
  return <CitationContext.Provider value={citations ?? null}>{tree}</CitationContext.Provider>;
}

const CitationContext = createContext<CitationHandlers | null>(null);

function LinkOrCitation({ href, children, node: _node, ...props }: ComponentProps<"a"> & { node?: unknown }) {
  const handlers = useContext(CitationContext);
  const n = href?.startsWith("#cite-") ? Number(href.slice(6)) : NaN;
  if (!handlers || Number.isNaN(n)) {
    return (
      <a href={href} {...props}>
        {children}
      </a>
    );
  }
  return <CitationChip n={n} handlers={handlers} />;
}

export type CitationHandlers = {
  /** Number of sources; [n] markers above this stay plain text. */
  count: number;
  active: number | null;
  onHover: (n: number | null) => void;
  onOpen: (n: number) => void;
};

/** Turns [n] markers into links the `a` renderer above swaps for chips. */
function linkCitations(content: string, count: number): string {
  return content.replace(/\[(\d{1,2})\](?!\()/g, (marker, digits: string) => {
    const n = Number(digits);
    return n >= 1 && n <= count ? `[${n}](#cite-${n})` : marker;
  });
}

function CitationChip({ n, handlers }: { n: number; handlers: CitationHandlers }) {
  return (
    <button
      type="button"
      onClick={() => handlers.onOpen(n)}
      onMouseEnter={() => handlers.onHover(n)}
      onMouseLeave={() => handlers.onHover(null)}
      onFocus={() => handlers.onHover(n)}
      onBlur={() => handlers.onHover(null)}
      aria-label={`Open source ${n}`}
      className={cn(
        "not-prose mx-0.5 inline-flex h-[1.15rem] min-w-[1.15rem] -translate-y-px items-center justify-center rounded px-1 align-middle",
        "font-mono text-[10px] font-semibold no-underline transition-colors duration-150",
        handlers.active === n
          ? "bg-primary text-primary-foreground"
          : "bg-primary/10 text-primary hover:bg-primary/20",
      )}
      data-testid={`citation-${n}`}
    >
      {n}
    </button>
  );
}

/**
 * Wraps a code block with a copy-to-clipboard button. Pulls the raw text
 * out of the children (rehype-highlight wraps it in spans, so we recurse).
 */
function PreWithCopy({ children, ...props }: { children?: ReactNode }) {
  const [copied, setCopied] = useState(false);
  const code = extractText(children);
  return (
    <div className="group relative my-2">
      <pre
        {...props}
        className="overflow-x-auto rounded-lg bg-zinc-900 p-3 text-xs leading-relaxed text-zinc-100"
      >
        {children}
      </pre>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(code);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          } catch {
            /* clipboard access denied — silently no-op */
          }
        }}
        className="absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-md bg-zinc-800/80 text-zinc-300 opacity-0 transition-opacity hover:bg-zinc-700 group-hover:opacity-100 focus:opacity-100"
        aria-label={copied ? "Copied" : "Copy code"}
        data-testid="copy-code-button"
      >
        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
      </button>
    </div>
  );
}

function extractText(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractText).join("");
  if (typeof node === "object" && "props" in node) {
    return extractText((node as { props: { children?: ReactNode } }).props.children);
  }
  return "";
}
