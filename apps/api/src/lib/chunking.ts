/**
 * Split text into overlapping chunks suitable for embedding.
 * Uses ~1000 character chunks with 150 char overlap, aligned to whitespace.
 */
export const TARGET_SIZE = 1000;
export const OVERLAP = 150;

// A cut between the two halves of a surrogate pair (emoji, some CJK) would
// leave broken characters at the edge of both chunks.
function isInsidePair(text: string, index: number): boolean {
  const code = text.charCodeAt(index);
  return index > 0 && code >= 0xdc00 && code <= 0xdfff;
}

export function chunkText(input: string): string[] {
  const text = input.replace(/\r\n/g, "\n").trim();
  if (!text) return [];

  if (text.length <= TARGET_SIZE) return [text];

  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + TARGET_SIZE, text.length);
    // try to break on whitespace
    if (end < text.length) {
      const slice = text.slice(start, end);
      const lastBreak = Math.max(
        slice.lastIndexOf("\n\n"),
        slice.lastIndexOf("\n"),
        slice.lastIndexOf(". "),
        slice.lastIndexOf(" "),
      );
      if (lastBreak > TARGET_SIZE * 0.5) end = start + lastBreak + 1;
      if (isInsidePair(text, end)) end -= 1;
    }
    const chunk = text.slice(start, end).trim();
    if (chunk) chunks.push(chunk);
    if (end >= text.length) break;
    start = Math.max(end - OVERLAP, start + 1);
    // Start the overlap at a word boundary so a cited chunk doesn't open
    // with half a word. Text with no spaces in the overlap is cut as is.
    if (/\S/.test(text[start - 1] ?? "")) {
      const nextSpace = text.slice(start, end).search(/\s/);
      if (nextSpace !== -1) start += nextSpace + 1;
    }
    if (isInsidePair(text, start)) start -= 1;
  }
  return chunks;
}
