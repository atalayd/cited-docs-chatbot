import type { Request, Response, NextFunction, RequestHandler } from "express";

/**
 * Lightweight in-memory abuse controls for the anonymous public endpoints.
 *
 * Why in-memory and not Redis: the public chat is a free-tier feature and the
 * caps are deliberately generous (30 chats/hour, 60 votes/hour per IP). The
 * goal is to stop drive-by floods, not enterprise-grade DDOS — a per-process
 * sliding window is the right amount of complexity for that. If the API ever
 * runs multi-instance, swap the `ipBuckets` map for Redis without changing
 * the call sites.
 *
 * Contracts:
 *  - `rateLimit({ bucket, limit, windowMs, ...})` returns an Express
 *    middleware that 429s the IP after `limit` requests within `windowMs`,
 *    optionally bumping a per-bot "abuse blocked" counter.
 *  - `honeypotGuard(...)` rejects requests that fill a hidden `website`
 *    body field (bots auto-fill every form field; humans never see it). Same
 *    counter bump so owners can see something is being blocked.
 *  - `getAbuseBlockedCount(publicId)` is what the Analytics tab reads.
 */

interface WindowEntry {
  count: number;
  resetAt: number;
}

// bucket name -> ip -> entry. Separate buckets so chat and feedback limits
// don't share state (a thumbs-up shouldn't burn a chat quota).
const ipBuckets = new Map<string, Map<string, WindowEntry>>();

// publicId -> count of blocked attempts (rate-limit + honeypot).
const abuseCounters = new Map<string, number>();

export function getAbuseBlockedCount(publicId: string | null | undefined): number {
  if (!publicId) return 0;
  return abuseCounters.get(publicId) ?? 0;
}

function bumpAbuse(publicId: string | undefined): void {
  if (!publicId) return;
  abuseCounters.set(publicId, (abuseCounters.get(publicId) ?? 0) + 1);
}

/**
 * Best-effort client IP. Express's `req.ip` honours the `trust proxy` setting
 * (we enable it in `app.ts` so the edge proxy's X-Forwarded-For is
 * respected). Falls back to the socket address if everything else is empty.
 */
function clientIp(req: Request): string {
  return req.ip ?? req.socket.remoteAddress ?? "unknown";
}

interface RateLimitOptions {
  /** Logical bucket name (e.g. "public-chat"). Buckets don't share state. */
  bucket: string;
  /** Max requests per IP within `windowMs`. */
  limit: number;
  /** Window length in milliseconds. */
  windowMs: number;
  /** User-facing 429 message. */
  message?: string;
  /**
   * If provided, return a `req.params` key whose value should be used as the
   * publicId for the abuse counter. We use this on the chat endpoint so the
   * KB owner sees blocked attempts on their Analytics tab.
   */
  publicIdParam?: string;
}

export function rateLimit(opts: RateLimitOptions): RequestHandler {
  const message =
    opts.message ??
    "Too many requests from your network. Please slow down and try again shortly.";
  return (req: Request, res: Response, next: NextFunction): void => {
    let bucket = ipBuckets.get(opts.bucket);
    if (!bucket) {
      bucket = new Map();
      ipBuckets.set(opts.bucket, bucket);
    }
    const ip = clientIp(req);
    const now = Date.now();
    const entry = bucket.get(ip);

    if (!entry || entry.resetAt <= now) {
      bucket.set(ip, { count: 1, resetAt: now + opts.windowMs });
      maybeSweep(bucket, now);
      next();
      return;
    }

    if (entry.count >= opts.limit) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      const publicId = opts.publicIdParam
        ? (req.params[opts.publicIdParam] as string | undefined)
        : undefined;
      bumpAbuse(publicId);
      res.status(429).json({
        error: message,
        retryAfterSeconds: retryAfterSec,
        rateLimited: true,
      });
      return;
    }

    entry.count += 1;
    next();
  };
}

/**
 * Periodic sweep so the bucket map can't grow without bound across long-lived
 * processes. Cheap because it only runs when we successfully insert a new
 * entry, and only walks the map when it's grown past a soft threshold.
 */
function maybeSweep(bucket: Map<string, WindowEntry>, now: number): void {
  if (bucket.size <= 5_000) return;
  for (const [ip, entry] of bucket) {
    if (entry.resetAt <= now) bucket.delete(ip);
  }
}

/**
 * Honeypot: bots blindly fill every form field, so we ship a hidden `website`
 * field in the chat payload that humans never populate. Any non-empty value
 * is treated as a bot and rejected without burning the legit rate-limit
 * quota for that IP.
 */
export function honeypotGuard(opts: { publicIdParam?: string } = {}): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    const trap = (req.body && (req.body as Record<string, unknown>).website) as
      | unknown
      | undefined;
    if (typeof trap === "string" && trap.trim().length > 0) {
      const publicId = opts.publicIdParam
        ? (req.params[opts.publicIdParam] as string | undefined)
        : undefined;
      bumpAbuse(publicId);
      res.status(429).json({
        error: "Request rejected.",
        rateLimited: true,
      });
      return;
    }
    next();
  };
}

/**
 * Test-only helper. Resets all in-memory state so unit tests are isolated.
 */
export function __resetRateLimitStateForTests(): void {
  ipBuckets.clear();
  abuseCounters.clear();
}
