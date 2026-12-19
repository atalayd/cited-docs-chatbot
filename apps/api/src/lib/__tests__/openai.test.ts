/**
 * The offline path: keyword embeddings and quoted answers. These are what a
 * fresh clone with no OPENAI_API_KEY runs on, so they get real assertions.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  embedTexts,
  EMBEDDING_DIM,
  lowConfidenceThreshold,
  MOCK_LOW_CONFIDENCE_THRESHOLD,
  mockChatReply,
} from "../openai";
import { isMockMode } from "../env";
import { contentWords } from "../mockEmbedding";

function cosine(a: number[], b: number[]): number {
  return a.reduce((sum, x, i) => sum + x * b[i], 0);
}

test("tests run without an OpenAI key", () => {
  assert.equal(isMockMode(), true);
  assert.equal(lowConfidenceThreshold(), MOCK_LOW_CONFIDENCE_THRESHOLD);
});

test("embeddings are deterministic unit vectors of EMBEDDING_DIM", async () => {
  const [a, b, c] = await embedTexts(["the hotel limit", "the hotel limit", "?"]);
  assert.equal(a.length, EMBEDDING_DIM);
  assert.deepEqual(a, b);
  for (const v of [a, c]) {
    const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
    assert.ok(Math.abs(norm - 1) < 1e-9, `norm ${norm}`);
  }
});

test("texts that share words score higher than unrelated ones", async () => {
  const [question, related, unrelated] = await embedTexts([
    "What is the hotel limit per night?",
    "The hotel limit is $180 per night in most cities.",
    "Your onboarding buddy answers questions about the launch pad.",
  ]);
  assert.ok(cosine(question, related) > 0.3);
  assert.ok(cosine(question, unrelated) < 0.05);
});

test("stop words and simple plurals don't change what matches", () => {
  assert.deepEqual(contentWords("The receipts for the hotels"), ["receipt", "hotel"]);
});

const passages = [
  {
    title: "Travel and expense policy",
    content:
      "Hotels. Book through the travel portal when you can. The hotel limit is $180 per night in most cities. Room service is on you.",
    score: 0.25,
  },
  {
    title: "New starter guide",
    content: "Your first day starts at 9:30 with coffee and a tour of the office.",
    score: 0.04,
  },
];

test("a confident answer quotes the matching sentence and cites it", () => {
  const reply = mockChatReply("What is the hotel limit per night?", passages, 0.1);
  assert.equal(reply, "The hotel limit is $180 per night in most cities. [1]");
});

test("passages under the cutoff are never quoted", () => {
  const reply = mockChatReply("hotel first day coffee", passages, 0.1);
  assert.doesNotMatch(reply, /coffee/);
  assert.doesNotMatch(reply, /\[2\]/);
});

test("a low best score says the documents don't cover it", () => {
  const reply = mockChatReply("Can I bring my dog?", [{ ...passages[1] }], 0.1);
  assert.match(reply, /^I couldn't find this in the documents\./);
  assert.match(reply, /scored 0\.04, under the 0\.10 cutoff/);
});

test("no passages at all is the same low-score answer", () => {
  assert.match(mockChatReply("anything", [], 0.1), /scored 0\.00, under the 0\.10 cutoff/);
});

test("an abbreviation like Co. doesn't cut a quoted sentence in half", () => {
  const reply = mockChatReply(
    "What does the policy cover?",
    [
      {
        title: "Policy",
        content: "This policy covers what Acme Rocket Co. pays back when you travel for work.",
        score: 0.3,
      },
    ],
    0.1,
  );
  assert.equal(reply, "This policy covers what Acme Rocket Co. pays back when you travel for work. [1]");
});
