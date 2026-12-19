import OpenAI from "openai";
import { env, isMockMode, onOpenAIKeyChange } from "./env";
import { logger } from "./logger";
import { contentWords, lexicalEmbedding } from "./mockEmbedding";

export { isOpenAIConfigured } from "./env";

export const EMBEDDING_MODEL = "text-embedding-3-small";
export const EMBEDDING_DIM = 1536;
export const CHAT_MODEL = env.OPENAI_CHAT_MODEL;

/**
 * Wire-format envelope for the SSE streaming chat endpoint. Every server
 * event is one of these JSON objects, sent as `data: <json>\n\n`.
 *  - `meta`  — first event: session/message ids and the source citations
 *  - `token` — incremental text chunks from the model
 *  - `done`  — last event on success
 *  - `error` — terminal error, optionally followed by `done`
 */
export type ChatStreamEvent =
  | {
      type: "meta";
      sessionId: string;
      messageId: string;
      sources: Array<{
        documentId: string | null;
        chunkId: string;
        title: string;
        snippet: string;
        score: number;
      }>;
      lowConfidenceThreshold: number;
    }
  | { type: "token"; text: string }
  | { type: "done" }
  | { type: "error"; error: string };

/**
 * Lazily-constructed OpenAI client. We can't bind the client at module-load
 * time because OPENAI_API_KEY may be supplied later via the in-app
 * "Connect OpenAI" setup flow. The cached instance is invalidated whenever
 * the key changes (see `onOpenAIKeyChange` registration below).
 */
let cachedClient: OpenAI | null = null;
let cachedKey: string | undefined;

export function getOpenAIClient(): OpenAI {
  const currentKey = env.OPENAI_API_KEY;
  if (!cachedClient || cachedKey !== currentKey) {
    cachedClient = new OpenAI({ apiKey: currentKey ?? "missing" });
    cachedKey = currentKey;
  }
  return cachedClient;
}

onOpenAIKeyChange(() => {
  cachedClient = null;
  cachedKey = undefined;
});

/**
 * Retrieval scores below this are treated as "the documents don't cover it":
 * the answer says so, and the question shows up in Analytics as needing a
 * better answer. text-embedding-3-small puts real matches around 0.5 and
 * above. The offline keyword embedder scores lower across the board (a
 * question shares only a handful of words with a 1,000-character chunk), so
 * it gets its own cutoff.
 */
export function lowConfidenceThreshold(): number {
  return isMockMode() ? MOCK_LOW_CONFIDENCE_THRESHOLD : OPENAI_LOW_CONFIDENCE_THRESHOLD;
}
export const OPENAI_LOW_CONFIDENCE_THRESHOLD = 0.5;
export const MOCK_LOW_CONFIDENCE_THRESHOLD = 0.1;

export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  if (isMockMode()) {
    return texts.map((t) => lexicalEmbedding(t, EMBEDDING_DIM));
  }
  const res = await getOpenAIClient().embeddings.create({
    model: EMBEDDING_MODEL,
    input: texts,
  });
  return res.data.map((d) => d.embedding);
}

export async function embedQuery(text: string): Promise<number[]> {
  const [vec] = await embedTexts([text]);
  return vec;
}

/** Instruction sent with the retrieved passages on the OpenAI path. */
export function contextInstruction(context: string): string {
  return context
    ? "Answer using the numbered passages below. After each claim, cite the passage it came from as [1], [2] and so on. " +
        "If the passages do not answer the question, say you don't know.\n\n" +
        context
    : "No passages were retrieved. If the question needs knowledge from the documents, say you don't know.";
}

// A full stop followed by a lowercase word is an abbreviation ("Acme
// Rocket Co. pays"), not the end of a sentence.
const SENTENCE_BREAK = /(?<=[.!?])\s+(?=[^\p{Ll}])|\n+/u;

function sentencesOf(text: string): string[] {
  return text
    .split(SENTENCE_BREAK)
    .map((s) => s.trim())
    .filter((s) => s.split(/\s+/).length >= 5);
}

/**
 * The answer used when there is no OpenAI key. It quotes the sentences from
 * the retrieved passages that share the most words with the question and
 * cites each one as [n], where n is the passage's position in the source
 * list. When the best passage scores under the cutoff it says so instead of
 * guessing.
 */
export function mockChatReply(
  question: string,
  snippets: Array<{ title: string; content: string; score: number }>,
  threshold: number = MOCK_LOW_CONFIDENCE_THRESHOLD,
): string {
  const best = snippets.reduce((max, s) => Math.max(max, s.score), 0);
  if (snippets.length === 0 || best < threshold) {
    return (
      "I couldn't find this in the documents. " +
      `The closest passage scored ${best.toFixed(2)}, under the ${threshold.toFixed(2)} cutoff, so I'd rather not guess. ` +
      "If people keep asking this, add a document that covers it."
    );
  }

  const asked = new Set(contentWords(question));
  const candidates = snippets.flatMap((s, source) =>
    s.score < threshold
      ? []
      : sentencesOf(s.content).map((text, position) => ({
          text,
          source,
          position,
          overlap: new Set(contentWords(text).filter((w) => asked.has(w))).size,
        })),
  );
  // One shared word ("day", "first") is usually a coincidence; ask for two
  // when the question has two to give.
  const minOverlap = Math.max(1, Math.min(2, asked.size));
  const picked = candidates
    .filter((c) => c.overlap >= minOverlap)
    .sort((a, b) => b.overlap - a.overlap || a.source - b.source || a.position - b.position)
    .slice(0, 3)
    .sort((a, b) => a.source - b.source || a.position - b.position);

  if (picked.length === 0) {
    return `The closest passage is from "${snippets[0].title}" [1], but no single sentence in it matches your question closely. Open the source below to read it.`;
  }

  const groups: string[] = [];
  for (let i = 0; i < picked.length; i++) {
    const c = picked[i];
    const lastOfGroup = picked[i + 1]?.source !== c.source;
    groups.push(lastOfGroup ? `${c.text} [${c.source + 1}]` : c.text);
  }
  return groups.join(" ");
}

/**
 * Validate that an OpenAI key is well-formed and accepted by the OpenAI API.
 * Calls `models.list()` because it's a cheap, free authenticated request.
 * Returns `{ ok: true }` on success and `{ ok: false, reason }` with a
 * user-facing string when the key is rejected.
 */
export async function validateOpenAIKey(
  key: string,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const trimmed = key.trim();
  if (!trimmed) {
    return { ok: false, reason: "Key is empty." };
  }
  if (!trimmed.startsWith("sk-")) {
    return {
      ok: false,
      reason: "OpenAI keys start with 'sk-'. Double-check what you pasted.",
    };
  }
  const probe = new OpenAI({ apiKey: trimmed });
  try {
    await probe.models.list();
    return { ok: true };
  } catch (err: unknown) {
    const status =
      typeof err === "object" && err !== null && "status" in err
        ? (err as { status?: number }).status
        : undefined;
    if (status === 401 || status === 403) {
      return {
        ok: false,
        reason: `OpenAI rejected this key (${status}). Double-check that you copied it in full and that it hasn't been revoked.`,
      };
    }
    // 429 means the key is valid but rate limited or out of quota — accept
    // it. The user can still configure billing on their OpenAI account; we'd
    // rather let them save the key than block on a transient quota state.
    if (status === 429) {
      logger.warn(
        "OpenAI key passed authentication but returned 429 (rate limit / quota). " +
          "Accepting the key. Chat and embedding calls may fail until the quota is sorted out.",
      );
      return { ok: true };
    }
    const message =
      err instanceof Error ? err.message : "Unknown error contacting OpenAI";
    return {
      ok: false,
      reason: `Could not verify key with OpenAI: ${message}`,
    };
  }
}

