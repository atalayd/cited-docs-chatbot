/**
 * Retrieval against the embedded Postgres (PGlite + pgvector), with the
 * offline embedder. Each test file runs in its own process, so this
 * database is private to this file.
 */
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { nanoid } from "nanoid";
import {
  db,
  documentChunksTable,
  documentsTable,
  knowledgeBasesTable,
  prepareDatabase,
} from "@workspace/db";
import { embedTexts } from "../openai";
import { citedDocumentIds, previewOf, retrieveChunks } from "../retrieval";

const KB = "kb_test";
const OTHER_KB = "kb_other";

async function addDoc(
  kbId: string,
  title: string,
  status: "ready" | "processing" | "failed",
  chunks: string[],
): Promise<string> {
  const id = nanoid();
  await db.insert(documentsTable).values({ id, knowledgeBaseId: kbId, title, status });
  const vectors = await embedTexts(chunks);
  await db.insert(documentChunksTable).values(
    chunks.map((content, i) => ({
      id: nanoid(),
      documentId: id,
      knowledgeBaseId: kbId,
      chunkIndex: i,
      content,
      embedding: vectors[i],
    })),
  );
  return id;
}

before(async () => {
  await prepareDatabase();
  for (const id of [KB, OTHER_KB]) {
    await db.insert(knowledgeBasesTable).values({ id, publicId: id, userId: "u1", name: id });
  }
  await addDoc(KB, "Travel policy", "ready", [
    "The hotel limit is $180 per night. Book hotels through the travel portal.",
    "Economy class for flights under six hours.",
  ]);
  await addDoc(KB, "Starter guide", "ready", [
    "Your first day starts at 9:30 with coffee. A hotel is booked for out-of-town starters.",
  ]);
  await addDoc(KB, "Draft parking policy", "processing", [
    "Hotel parking and hotel valet are covered up to $40 per night.",
  ]);
  await addDoc(KB, "Broken upload", "failed", ["Hotel hotel hotel night night limit."]);
  await addDoc(OTHER_KB, "Someone else's policy", "ready", [
    "The hotel limit per night is $500.",
  ]);
});

test("results come back best match first", async () => {
  const results = await retrieveChunks(KB, "What is the hotel limit per night?", 5);
  assert.ok(results.length >= 2);
  assert.match(results[0].content, /hotel limit is \$180/);
  assert.equal(results[0].title, "Travel policy");
  for (let i = 1; i < results.length; i++) {
    assert.ok(results[i - 1].score >= results[i].score, "scores must not increase");
  }
});

test("only ready documents are searched", async () => {
  const results = await retrieveChunks(KB, "hotel parking valet night limit", 10);
  const titles = new Set(results.map((r) => r.title));
  assert.ok(!titles.has("Draft parking policy"), "processing document leaked into results");
  assert.ok(!titles.has("Broken upload"), "failed document leaked into results");
});

test("other knowledge bases are never searched", async () => {
  const results = await retrieveChunks(KB, "hotel limit per night", 10);
  assert.ok(results.every((r) => !r.content.includes("$500")));
});

test("the limit caps the number of chunks", async () => {
  const results = await retrieveChunks(KB, "hotel", 1);
  assert.equal(results.length, 1);
});

test("a question the documents don't cover scores near zero", async () => {
  const results = await retrieveChunks(KB, "Can I bring my dog?", 5);
  const best = Math.max(...results.map((r) => r.score));
  assert.ok(best < 0.05, `best score ${best}`);
});

test("a short passage preview is the whole passage", () => {
  assert.equal(previewOf("  Book hotels\nthrough the portal. "), "Book hotels through the portal.");
});

test("a long passage preview stops at a word and ends with an ellipsis", () => {
  const passage = "Taxis are fine late at night or with heavy luggage. ".repeat(10);
  const preview = previewOf(passage, 60);
  assert.ok(preview.length <= 61, `preview is ${preview.length} characters`);
  assert.ok(preview.endsWith("…"));
  const lastWord = preview.slice(0, -1).split(" ").pop() ?? "";
  assert.ok(passage.split(/\s+/).includes(lastWord), `"${lastWord}" is a cut-off word`);
});

test("a passage with no spaces is still cut to length", () => {
  const preview = previewOf("x".repeat(500), 60);
  assert.equal(preview, `${"x".repeat(60)}…`);
});

const SOURCES = [
  { documentId: "travel" },
  { documentId: "starter" },
  { documentId: "travel" },
];

test("cited documents are the ones the answer's [n] markers point to", () => {
  assert.deepEqual(citedDocumentIds("Hotels cost $180 [1]. Coffee at 9:30 [2].", SOURCES), [
    "travel",
    "starter",
  ]);
});

test("a document cited twice is counted once", () => {
  assert.deepEqual(citedDocumentIds("One [1]. Two [3]. Three [1][3].", SOURCES), ["travel"]);
});

test("passages the answer retrieved but never cites are not cited", () => {
  assert.deepEqual(citedDocumentIds("Hotels cost $180. [2]", SOURCES), ["starter"]);
  assert.deepEqual(citedDocumentIds("I couldn't find this in the documents.", SOURCES), []);
});

test("markers past the source list and markdown links are not citations", () => {
  assert.deepEqual(citedDocumentIds("See [4] and [the guide](https://example.com) [2](#x).", SOURCES), []);
});
