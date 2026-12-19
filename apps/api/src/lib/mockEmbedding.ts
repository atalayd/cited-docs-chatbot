/**
 * Offline stand-in for OpenAI embeddings, used when no OPENAI_API_KEY is set.
 *
 * Each text becomes a hashed bag of words: lower-cased, stop words dropped,
 * crude suffix stripping, every word hashed into one of EMBEDDING_DIM slots.
 * Two texts score high when they share words, so retrieval in demo mode
 * behaves like keyword search. It knows nothing about meaning ("car" and
 * "vehicle" do not match), which is the honest trade for needing no key.
 */

const STOP_WORDS = new Set(
  (
    "a about above after again all also am an and any are as at be because been before being " +
    "below between both but by can could did do does doing down during each few for from further " +
    "had has have having he her here hers him his how i if in into is it its itself just me more " +
    "most my no nor not now of off on once only or other our ours out over own same she should so " +
    "some such than that the their theirs them then there these they this those through to too " +
    "under until up very was we were what when where which while who whom why will with would " +
    "you your yours yourself get got per may might must shall us let lets"
  ).split(" "),
);

export function stem(word: string): string {
  if (word.length > 5 && word.endsWith("ing")) return word.slice(0, -3);
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (/(s|x|z|ch|sh)es$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && /[^sui]s$/.test(word)) return word.slice(0, -1);
  return word;
}

/** Content words of a text, stemmed, in order (duplicates kept). */
export function contentWords(text: string): string[] {
  const words = text.toLowerCase().normalize("NFKC").match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.filter((w) => !STOP_WORDS.has(w) && w.length > 1).map(stem);
}

/** FNV-1a, 32-bit. Stable across runs and platforms. */
function hash(word: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < word.length; i++) {
    h ^= word.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function lexicalEmbedding(text: string, dim: number): number[] {
  const counts = new Map<string, number>();
  for (const w of contentWords(text)) counts.set(w, (counts.get(w) ?? 0) + 1);

  const vec = new Array<number>(dim).fill(0);
  for (const [word, tf] of counts) {
    const h = hash(word);
    // The top bit picks a sign so colliding words partly cancel instead of
    // always adding up.
    const sign = h & 0x80000000 ? -1 : 1;
    vec[h % dim] += sign * (1 + Math.log(tf));
  }

  let norm = 0;
  for (const v of vec) norm += v * v;
  if (norm === 0) {
    // No content words at all ("hi", "?"). A fixed unit vector keeps pgvector
    // happy (a zero vector has no cosine) and matches nothing in particular.
    vec[0] = 1;
    return vec;
  }
  norm = Math.sqrt(norm);
  return vec.map((v) => v / norm);
}
