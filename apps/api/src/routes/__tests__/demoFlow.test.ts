/**
 * The zero-key demo from end to end over HTTP: seeded workspace, a question
 * the documents answer, one they don't, and the analytics list that should
 * pick up the second one.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { prepareDatabase } from "@workspace/db";
import app from "../../app";
import { seedDemoWorkspace, DEMO_KB_PUBLIC_ID } from "../../lib/demoWorkspace";

let server: Server;
let base = "";

before(async () => {
  await prepareDatabase();
  await seedDemoWorkspace();
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});

after(() => {
  server.close();
});

type Reply = { reply: string; sources: Array<{ title: string; chunkId: string; score: number }> };

async function ask(message: string): Promise<Reply> {
  const res = await fetch(`${base}/public/bots/${DEMO_KB_PUBLIC_ID}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, sessionId: "test-session-1" }),
  });
  assert.equal(res.status, 200);
  return (await res.json()) as Reply;
}

async function demoKbId(): Promise<string> {
  const kbs = (await (await fetch(`${base}/knowledge-bases`)).json()) as Array<{
    id: string;
    publicId: string;
  }>;
  const kb = kbs.find((k) => k.publicId === DEMO_KB_PUBLIC_ID);
  assert.ok(kb, "demo knowledge base missing");
  return kb.id;
}

test("the local user sees the seeded knowledge base without signing in", async () => {
  const id = await demoKbId();
  const docs = (await (await fetch(`${base}/knowledge-bases/${id}/documents`)).json()) as Array<{
    status: string;
  }>;
  assert.equal(docs.length, 2);
  assert.ok(docs.every((d) => d.status === "ready"));
});

test("an answerable question is quoted from the right document with a citation", async () => {
  const { reply, sources } = await ask("What is the hotel limit per night?");
  assert.match(reply, /\$180 per night/);
  assert.match(reply, /\[1\]/);
  assert.equal(sources[0].title, "Travel and expense policy");

  const chunk = await fetch(`${base}/public/chunks/${sources[0].chunkId}`);
  assert.equal(chunk.status, 200);
  assert.match(((await chunk.json()) as { content: string }).content, /\$180 per night/);
});

test("an unanswerable question is refused and lands in analytics", async () => {
  const question = "Can I bring my dog to the office?";
  const { reply } = await ask(question);
  assert.match(reply, /^I couldn't find this in the documents/);

  const id = await demoKbId();
  const analytics = (await (await fetch(`${base}/knowledge-bases/${id}/analytics`)).json()) as {
    needsBetterAnswer: Array<{ question: string; retrievalMaxScore: number }>;
    lowConfidenceThreshold: number;
  };
  const flagged = analytics.needsBetterAnswer.find((q) => q.question === question);
  assert.ok(flagged, "unanswered question missing from analytics");
  assert.ok(flagged.retrievalMaxScore < analytics.lowConfidenceThreshold);
  assert.ok(
    !analytics.needsBetterAnswer.some((q) => q.question === "What is the hotel limit per night?"),
    "answered question should not be flagged",
  );
});

test("a reloaded conversation keeps each answer's sources and score", async () => {
  await ask("How many holiday days do I get?");
  const res = await fetch(
    `${base}/public/bots/${DEMO_KB_PUBLIC_ID}/messages?sessionId=test-session-1`,
  );
  assert.equal(res.status, 200);
  const rows = (await res.json()) as Array<{
    role: string;
    content: string;
    sources: Array<{ chunkId: string; title: string; snippet: string; score: number }>;
    retrievalMaxScore: number | null;
    lowConfidenceThreshold: number;
  }>;
  const answer = rows.find((r) => r.role === "assistant" && /25 days/.test(r.content));
  assert.ok(answer, "holiday answer missing from the restored thread");
  assert.ok(answer.sources.length > 0, "restored answer lost its sources");
  assert.equal(answer.sources[0].title, "New starter guide");
  assert.equal(answer.retrievalMaxScore?.toFixed(3), answer.sources[0].score.toFixed(3));
  assert.ok(answer.lowConfidenceThreshold > 0);
  assert.ok(rows.filter((r) => r.role === "user").every((r) => r.sources.length === 0));
  const answerAt = rows.indexOf(answer);
  assert.equal(rows[answerAt - 1]?.role, "user", "the question must come right before its answer");
  assert.equal(rows[answerAt - 1]?.content, "How many holiday days do I get?");
});

type TopSource = { title: string; citationCount: number };

async function citationCounts(): Promise<Map<string, number>> {
  const id = await demoKbId();
  const analytics = (await (await fetch(`${base}/knowledge-bases/${id}/analytics`)).json()) as {
    topSources: TopSource[];
  };
  return new Map(analytics.topSources.map((s) => [s.title, s.citationCount]));
}

test("top cited sources count only the documents an answer cites", async () => {
  const before = await citationCounts();
  // Both documents come back for each of these questions, but the first is
  // refused and the second quotes only the travel policy.
  await ask("Can I bring my dog to the office?");
  await ask("What is the hotel limit per night?");
  const after = await citationCounts();
  const delta = (title: string): number => (after.get(title) ?? 0) - (before.get(title) ?? 0);
  assert.equal(delta("Travel and expense policy"), 1);
  assert.equal(delta("New starter guide"), 0);
});

test("the seeded history counts no citation for a refused question", async () => {
  const counts = await citationCounts();
  const id = await demoKbId();
  const analytics = (await (await fetch(`${base}/knowledge-bases/${id}/analytics`)).json()) as {
    totalAnswers: number;
  };
  // Two seeded questions (wifi, parental leave) are refused, so no document
  // can have been cited by every answer.
  for (const [title, n] of counts) {
    assert.ok(n < analytics.totalAnswers, `${title} cited ${n} times in ${analytics.totalAnswers} answers`);
  }
});

test("daily volume is grouped by the viewer's calendar day", async () => {
  await ask("How long do I have to submit receipts?");
  const id = await demoKbId();
  const lastBar = async (tz: string): Promise<{ date: string; count: number }> => {
    const res = await fetch(`${base}/knowledge-bases/${id}/analytics?tz=${encodeURIComponent(tz)}`);
    assert.equal(res.status, 200);
    const { dailyVolume } = (await res.json()) as {
      dailyVolume: Array<{ date: string; count: number }>;
    };
    assert.equal(dailyVolume.length, 14);
    return dailyVolume[dailyVolume.length - 1];
  };
  const today = (timeZone: string): string =>
    new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());

  // UTC+14 and UTC-12 are never on the same date.
  for (const tz of ["Pacific/Kiritimati", "Etc/GMT+12"]) {
    const bar = await lastBar(tz);
    assert.equal(bar.date, today(tz), tz);
    assert.ok(bar.count >= 1, `the question asked just now is missing from today in ${tz}`);
  }
  assert.equal((await lastBar("Not/AZone")).date, today("UTC"));
});
