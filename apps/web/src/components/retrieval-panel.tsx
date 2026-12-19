import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ChevronDown, Search } from "lucide-react";
import { cn } from "@/lib/utils";

export type RetrievedSource = {
  documentId: string;
  chunkId?: string;
  title: string;
  snippet: string;
  score: number;
};

const easeOut = [0.23, 1, 0.32, 1] as const;

/**
 * The passages the search returned for one answer, best first, each with
 * its similarity score drawn against the cutoff. The bars share one scale
 * (a little past the best score or the cutoff, whichever is higher) so the
 * cutoff tick lines up across cards.
 */
export function RetrievalPanel({
  sources,
  threshold,
  highlighted,
  onOpen,
  onHighlight,
  idPrefix,
}: {
  sources: RetrievedSource[];
  threshold?: number;
  /** 1-based citation number to highlight, from a hovered [n] chip. */
  highlighted: number | null;
  onOpen: (source: RetrievedSource, n: number) => void;
  onHighlight: (n: number | null) => void;
  idPrefix: string;
}) {
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(true);
  const best = sources.reduce((max, s) => Math.max(max, s.score), 0);
  const scaleMax = Math.max(best, threshold ?? 0, 0.05) * 1.15;
  const cutoffAt = threshold !== undefined ? threshold / scaleMax : null;
  const nothingAboveCutoff = threshold !== undefined && best < threshold;

  return (
    <div className="mt-1 w-full rounded-lg border bg-card shadow-sm overflow-hidden print:hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
        data-testid={`${idPrefix}-toggle`}
      >
        <span className="inline-flex items-center gap-1.5 font-medium">
          <Search className="w-3 h-3" />
          {sources.length} {sources.length === 1 ? "passage" : "passages"} searched
        </span>
        <span className="inline-flex items-center gap-2">
          {threshold !== undefined && (
            <span className="font-mono text-[10px]">cutoff {threshold.toFixed(2)}</span>
          )}
          <ChevronDown className={cn("w-3.5 h-3.5 transition-transform", open && "rotate-180")} />
        </span>
      </button>

      {open && (
        <ol className="border-t bg-muted/10 p-2 space-y-1.5">
          {sources.map((s, i) => {
            const n = i + 1;
            const below = threshold !== undefined && s.score < threshold;
            return (
              <motion.li
                key={s.chunkId ?? i}
                initial={reduce ? { opacity: 0 } : { opacity: 0, transform: "translateY(6px)" }}
                animate={reduce ? { opacity: 1 } : { opacity: 1, transform: "translateY(0px)" }}
                transition={{ duration: 0.22, ease: easeOut, delay: i * 0.06 }}
              >
                <button
                  type="button"
                  onClick={() => onOpen(s, n)}
                  onMouseEnter={() => onHighlight(n)}
                  onMouseLeave={() => onHighlight(null)}
                  onFocus={() => onHighlight(n)}
                  onBlur={() => onHighlight(null)}
                  className={cn(
                    "w-full text-left rounded-md border border-transparent px-2.5 py-2",
                    "transition-[background-color,border-color,opacity] duration-150",
                    "hover:bg-muted/50",
                    highlighted === n && "border-primary/50 bg-primary/5",
                    below && highlighted !== n && "opacity-55",
                  )}
                  data-testid={`${idPrefix}-source-${n}`}
                >
                  <div className="flex items-baseline gap-2">
                    <span
                      className={cn(
                        "inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded px-1 font-mono text-[10px] font-semibold",
                        highlighted === n
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      {n}
                    </span>
                    {/* Wraps instead of truncating: on a phone the "under
                        cutoff" label leaves too little room for a title. */}
                    <span className="flex-1 min-w-0 line-clamp-2 break-words text-xs font-semibold text-foreground">
                      {s.title}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                      {below ? "under cutoff · " : ""}
                      {s.score.toFixed(2)}
                    </span>
                  </div>
                  <div className="relative mt-1.5 h-1 rounded-full bg-muted">
                    <motion.div
                      className={cn(
                        "absolute inset-y-0 left-0 w-full origin-left rounded-full",
                        below ? "bg-muted-foreground/40" : "bg-primary",
                      )}
                      initial={reduce ? false : { transform: "scaleX(0)" }}
                      animate={{ transform: `scaleX(${Math.min(1, Math.max(0, s.score) / scaleMax)})` }}
                      transition={{ duration: 0.45, ease: easeOut, delay: 0.1 + i * 0.06 }}
                    />
                    {cutoffAt !== null && (
                      <span
                        aria-hidden
                        className="absolute -top-0.5 h-2 w-px bg-amber-500"
                        style={{ left: `${cutoffAt * 100}%` }}
                      />
                    )}
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground line-clamp-2">
                    {s.snippet}
                  </p>
                </button>
              </motion.li>
            );
          })}
        </ol>
      )}

      {nothingAboveCutoff && (
        <p className="border-t bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          No passage reached the cutoff. Questions like this one are listed under Analytics, in
          "Needs a better answer".
        </p>
      )}
    </div>
  );
}
