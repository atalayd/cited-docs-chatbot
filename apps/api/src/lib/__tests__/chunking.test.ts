import { test } from "node:test";
import assert from "node:assert/strict";
import { chunkText, OVERLAP, TARGET_SIZE } from "../chunking";

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

function words(n: number): string {
  return Array.from({ length: n }, (_, i) => `word${i}`).join(" ");
}

test("empty and whitespace-only text gives no chunks", () => {
  assert.deepEqual(chunkText(""), []);
  assert.deepEqual(chunkText("   \n\t  "), []);
});

test("short text is one trimmed chunk", () => {
  assert.deepEqual(chunkText("  Hotels are capped at $180 a night.  "), [
    "Hotels are capped at $180 a night.",
  ]);
});

test("text of exactly TARGET_SIZE characters stays in one chunk", () => {
  const text = "a".repeat(TARGET_SIZE);
  assert.deepEqual(chunkText(text), [text]);
});

test("one character over TARGET_SIZE splits into two chunks", () => {
  const chunks = chunkText("a".repeat(TARGET_SIZE + 1));
  assert.equal(chunks.length, 2);
  assert.equal(chunks[0].length, TARGET_SIZE);
  // The second chunk re-reads the overlap plus the one extra character.
  assert.equal(chunks[1].length, OVERLAP + 1);
});

test("chunks stay within TARGET_SIZE and break on whitespace", () => {
  const chunks = chunkText(words(800));
  assert.ok(chunks.length > 1);
  for (const c of chunks) {
    assert.ok(c.length <= TARGET_SIZE, `chunk of ${c.length} chars`);
    assert.match(c, /^word\d+/, "chunk should start on a word boundary");
    assert.match(c, /word\d+$/, "chunk should end on a word boundary");
  }
});

test("consecutive chunks overlap and together cover every word", () => {
  const text = words(800);
  const chunks = chunkText(text);
  for (let i = 1; i < chunks.length; i++) {
    const head = chunks[i].slice(0, 60);
    assert.ok(chunks[i - 1].includes(head), `chunk ${i} does not overlap chunk ${i - 1}`);
  }
  const seen = new Set(chunks.flatMap((c) => c.split(" ")));
  for (const w of text.split(" ")) assert.ok(seen.has(w), `${w} was lost`);
});

test("Windows line endings are normalised", () => {
  assert.deepEqual(chunkText("line one\r\nline two"), ["line one\nline two"]);
});

test("emoji and other surrogate pairs are never cut in half", () => {
  // The leading "a" puts every pair on an odd offset, so a naive cut at
  // 1000 or at end - 150 would land between the two halves.
  const text = `a${"😀".repeat(1200)}`;
  const chunks = chunkText(text);
  assert.ok(chunks.length > 1);
  for (const c of chunks) assert.doesNotMatch(c, LONE_SURROGATE);
});

test("accented and CJK text keeps its characters intact", () => {
  const text = `${"Café déjà vu. ".repeat(60)}${"日本語のテキスト。".repeat(80)}`;
  const chunks = chunkText(text);
  assert.ok(chunks.length > 1);
  assert.ok(chunks[0].startsWith("Café déjà vu."));
  assert.ok(chunks.at(-1)!.endsWith("日本語のテキスト。"));
});
