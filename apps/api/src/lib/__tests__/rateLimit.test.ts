/**
 * Unit tests for the in-memory abuse-control middlewares.
 *
 * Express isn't booted here — we drive the middlewares directly with stub
 * req/res objects. That keeps the tests fast and lets us exercise the
 * sliding-window edges (reset, exhaust, second IP, honeypot) without HTTP
 * setup. End-to-end coverage of the wired-up routes is left to the e2e
 * suite.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import type { Request, Response } from "express";
import {
  rateLimit,
  honeypotGuard,
  getAbuseBlockedCount,
  __resetRateLimitStateForTests,
} from "../../middlewares/rateLimit";

interface CapturedResponse {
  status: number | null;
  body: unknown;
  headers: Record<string, string>;
}

function makeReqRes(opts: {
  ip?: string;
  body?: Record<string, unknown>;
  params?: Record<string, string>;
}): { req: Request; res: Response; captured: CapturedResponse } {
  const req = {
    ip: opts.ip ?? "1.2.3.4",
    socket: { remoteAddress: opts.ip ?? "1.2.3.4" },
    body: opts.body ?? {},
    params: opts.params ?? {},
  } as unknown as Request;
  const captured: CapturedResponse = { status: null, body: null, headers: {} };
  const res = {
    status(code: number) {
      captured.status = code;
      return this;
    },
    json(payload: unknown) {
      captured.body = payload;
      return this;
    },
    setHeader(name: string, value: string) {
      captured.headers[name.toLowerCase()] = value;
      return this;
    },
  } as unknown as Response;
  return { req, res, captured };
}

function runMiddleware(
  mw: (req: Request, res: Response, next: () => void) => void,
  req: Request,
  res: Response,
): boolean {
  let called = false;
  mw(req, res, () => {
    called = true;
  });
  return called;
}

test("rateLimit allows up to limit then 429s, with Retry-After", () => {
  __resetRateLimitStateForTests();
  const mw = rateLimit({
    bucket: "t1",
    limit: 3,
    windowMs: 60_000,
    publicIdParam: "publicId",
  });

  for (let i = 0; i < 3; i++) {
    const { req, res, captured } = makeReqRes({
      ip: "10.0.0.1",
      params: { publicId: "bot-a" },
    });
    assert.equal(runMiddleware(mw, req, res), true, `request ${i} should pass`);
    assert.equal(captured.status, null);
  }

  const { req, res, captured } = makeReqRes({
    ip: "10.0.0.1",
    params: { publicId: "bot-a" },
  });
  assert.equal(runMiddleware(mw, req, res), false, "4th request should be blocked");
  assert.equal(captured.status, 429);
  assert.match(String(captured.headers["retry-after"]), /^\d+$/);
  assert.equal(getAbuseBlockedCount("bot-a"), 1);
});

test("rateLimit isolates IPs from each other", () => {
  __resetRateLimitStateForTests();
  const mw = rateLimit({ bucket: "t2", limit: 1, windowMs: 60_000 });

  const a1 = makeReqRes({ ip: "1.1.1.1" });
  assert.equal(runMiddleware(mw, a1.req, a1.res), true);
  const a2 = makeReqRes({ ip: "1.1.1.1" });
  assert.equal(runMiddleware(mw, a2.req, a2.res), false);

  // Different IP, fresh quota.
  const b1 = makeReqRes({ ip: "2.2.2.2" });
  assert.equal(runMiddleware(mw, b1.req, b1.res), true);
});

test("rateLimit window resets after expiry", () => {
  __resetRateLimitStateForTests();
  const realNow = Date.now;
  let now = 1_000_000;
  Date.now = () => now;
  try {
    const mw = rateLimit({ bucket: "t3", limit: 1, windowMs: 1_000 });
    const r1 = makeReqRes({ ip: "9.9.9.9" });
    assert.equal(runMiddleware(mw, r1.req, r1.res), true);
    const r2 = makeReqRes({ ip: "9.9.9.9" });
    assert.equal(runMiddleware(mw, r2.req, r2.res), false);

    now += 2_000; // jump past window
    const r3 = makeReqRes({ ip: "9.9.9.9" });
    assert.equal(runMiddleware(mw, r3.req, r3.res), true);
  } finally {
    Date.now = realNow;
  }
});

test("honeypotGuard blocks filled trap field and bumps counter", () => {
  __resetRateLimitStateForTests();
  const mw = honeypotGuard({ publicIdParam: "publicId" });

  const { req, res, captured } = makeReqRes({
    body: { message: "hi", website: "http://spammer.example" },
    params: { publicId: "bot-b" },
  });
  assert.equal(runMiddleware(mw, req, res), false);
  assert.equal(captured.status, 429);
  assert.equal(getAbuseBlockedCount("bot-b"), 1);
});

test("trust-proxy hop limit prevents X-Forwarded-For spoofing of req.ip", async () => {
  // Boots a tiny Express app with the same `trust proxy` setting we use in
  // production (1 hop) and proves that an attacker who tacks extra
  // X-Forwarded-For values onto their request can't change the IP the
  // rate limiter keys on. Without this, the rate limit is bypassable.
  __resetRateLimitStateForTests();
  const express = (await import("express")).default;
  const http = await import("node:http");

  const app = express();
  app.set("trust proxy", 1); // mirror app.ts default
  app.use(express.json());
  const observed: string[] = [];
  app.post(
    "/probe/:publicId",
    rateLimit({ bucket: "spoof-test", limit: 2, windowMs: 60_000, publicIdParam: "publicId" }),
    (req, res) => {
      observed.push(req.ip ?? "");
      res.json({ ip: req.ip });
    },
  );

  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("no addr");
  const port = addr.port;

  async function send(xff: string): Promise<{ status: number }> {
    const res = await fetch(`http://127.0.0.1:${port}/probe/bot-spoof`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": xff },
      body: "{}",
    });
    return { status: res.status };
  }

  // Models the production topology: the trusted edge proxy reliably
  // APPENDS the real client IP to whatever XFF the attacker sent. So even
  // if an attacker prepends garbage and rotates it across requests, the
  // rightmost entry — the only one Express uses with `trust proxy: 1` —
  // is always the real client IP and the limiter keys on that. The 3rd
  // request from the same real client must 429.
  const REAL_CLIENT = "203.0.113.42";
  const r1 = await send(`9.9.9.1, 9.9.9.2, ${REAL_CLIENT}`);
  const r2 = await send(`8.8.8.1, ${REAL_CLIENT}`);
  const r3 = await send(`7.7.7.1, 6.6.6.1, ${REAL_CLIENT}`);
  assert.equal(r1.status, 200, "1st request allowed");
  assert.equal(r2.status, 200, "2nd request allowed");
  assert.equal(
    r3.status,
    429,
    "3rd request must be blocked — spoofed XFF prefix must not unlock fresh quota",
  );
  // Sanity: every observed IP is the rightmost (trusted) hop, never any
  // attacker-controlled left-side value like 9.9.9.1 / 8.8.8.1 / 7.7.7.1.
  for (const ip of observed) {
    assert.equal(ip, REAL_CLIENT, `req.ip leaked spoofed XFF: ${ip}`);
  }

  await new Promise<void>((r) => server.close(() => r()));
});

test("honeypotGuard ignores empty/missing trap", () => {
  __resetRateLimitStateForTests();
  const mw = honeypotGuard({ publicIdParam: "publicId" });

  const r1 = makeReqRes({ body: { message: "hi" }, params: { publicId: "bot-c" } });
  assert.equal(runMiddleware(mw, r1.req, r1.res), true);

  const r2 = makeReqRes({
    body: { message: "hi", website: "   " },
    params: { publicId: "bot-c" },
  });
  assert.equal(runMiddleware(mw, r2.req, r2.res), true);
  assert.equal(getAbuseBlockedCount("bot-c"), 0);
});
