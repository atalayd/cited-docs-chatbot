import * as cheerio from "cheerio";
import { promises as dns, type LookupAddress } from "node:dns";
import net from "node:net";

export const FETCH_TIMEOUT_MS = 10_000;
export const MAX_HTML_BYTES = 5 * 1024 * 1024; // 5 MB raw HTML
const MAX_REDIRECTS = 5;
const ALLOWED_PORTS = new Set(["", "80", "443"]);

export type UrlIngestResult = {
  title: string;
  text: string;
  finalUrl: string;
};

// ---------------------------------------------------------------------------
// SSRF defenses
// ---------------------------------------------------------------------------
//
// A naive `fetch(userUrl, { redirect: "follow" })` is unsafe:
//  1. The hostname can resolve to a private/loopback address (DNS rebinding,
//     attacker-controlled DNS records pointing at 169.254.169.254, etc.).
//  2. Even if the original hostname is fine, a 30x redirect can hop to one
//     that isn't.
//  3. Non-standard ports can target internal services (e.g. :6379, :5432).
//
// So we:
//  - Reject anything that isn't http(s) on port 80/443.
//  - Resolve every hostname (initial + every redirect) and reject if any
//    A/AAAA record lands inside a private/loopback/link-local range.
//  - Follow redirects manually so we can re-run all of the above on each hop.

export function assertSafeUrl(input: string): URL {
  let u: URL;
  try {
    u = new URL(input);
  } catch {
    throw new Error("That doesn't look like a valid URL.");
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new Error("Only http(s) URLs are supported.");
  }
  if (!ALLOWED_PORTS.has(u.port)) {
    throw new Error("Only the standard web ports (80/443) are allowed.");
  }
  // Cheap pre-DNS hostname check — rejects the obvious literal cases before
  // we spend a syscall on lookup. The DNS check below catches everything
  // else, including hostnames that resolve to private space.
  // URL.hostname returns IPv6 literals wrapped in `[…]`; strip them for the
  // IP-form check so `http://[::1]/` is correctly classified as IPv6.
  const rawHost = u.hostname.toLowerCase();
  const host = rawHost.startsWith("[") && rawHost.endsWith("]")
    ? rawHost.slice(1, -1)
    : rawHost;
  const literalBlocked = ["localhost", "ip6-localhost", "ip6-loopback"];
  if (literalBlocked.includes(host)) {
    throw new Error("That host isn't reachable from the crawler.");
  }
  if (net.isIP(host) && isPrivateAddress(host)) {
    throw new Error("Private network addresses aren't allowed.");
  }
  return u;
}

/**
 * Resolve every A/AAAA record for `hostname` and throw if ANY of them is in
 * private/loopback/link-local space. We check *all* records because a
 * malicious DNS server can return both a public address (passes the check)
 * and a private one (gets fetched on a retry / round-robin).
 */
async function assertHostResolvesPublic(hostname: string): Promise<void> {
  // If it's already a literal IP, assertSafeUrl handled it.
  if (net.isIP(hostname)) return;
  let records: LookupAddress[];
  try {
    records = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new Error(`Could not resolve ${hostname}.`);
  }
  if (records.length === 0) {
    throw new Error(`Could not resolve ${hostname}.`);
  }
  for (const r of records) {
    if (isPrivateAddress(r.address)) {
      throw new Error("That host resolves to a private address.");
    }
  }
}

function isPrivateAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split(".").map(Number);
    if (parts.some((n) => Number.isNaN(n))) return true; // be conservative
    const [a, b] = parts;
    if (a === 10) return true;
    if (a === 127) return true; // loopback
    if (a === 0) return true; // "this network"
    if (a === 169 && b === 254) return true; // link-local incl. AWS metadata
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === "::1" || lower === "::") return true;
    if (lower.startsWith("fe80:")) return true; // link-local
    if (lower.startsWith("fc") || lower.startsWith("fd")) return true; // ULA
    if (lower.startsWith("ff")) return true; // multicast
    // IPv4-mapped IPv6 (::ffff:1.2.3.4) — recurse on the v4 part.
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]);
    return false;
  }
  return true; // unknown family — be conservative
}

/**
 * Manually follow up to MAX_REDIRECTS hops, running the full SSRF check on
 * every URL we're about to fetch. `redirect: "manual"` makes fetch return
 * the 30x response body itself; we read `Location` and loop.
 */
async function safeFetchWithRedirects(startUrl: URL, signal: AbortSignal): Promise<Response> {
  let current = startUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    assertSafeUrl(current.toString()); // re-check protocol/port on every hop
    await assertHostResolvesPublic(current.hostname);

    const res = await fetch(current.toString(), {
      signal,
      redirect: "manual",
      headers: {
        "User-Agent": "CitedDocsChatbot/1.0",
        Accept: "text/html,application/xhtml+xml",
      },
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) {
        throw new Error(`Redirect with no Location header (HTTP ${res.status}).`);
      }
      let next: URL;
      try {
        next = new URL(location, current);
      } catch {
        throw new Error(`Invalid redirect target: ${location}`);
      }
      // Drain the redirect body so the connection can be reused.
      try { await res.arrayBuffer(); } catch { /* ignore */ }
      current = next;
      continue;
    }
    return res;
  }
  throw new Error(`Too many redirects (>${MAX_REDIRECTS}).`);
}

/**
 * Fetch a URL, extract human-readable main text. Strategy: try `<article>`,
 * `<main>`, then largest text-bearing container, then `<body>`. Strips nav,
 * scripts, styles, asides, footers.
 */
export async function ingestUrl(rawUrl: string): Promise<UrlIngestResult> {
  const url = assertSafeUrl(rawUrl);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);

  let res: Response;
  try {
    res = await safeFetchWithRedirects(url, ctrl.signal);
  } catch (err) {
    clearTimeout(timer);
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(`Request timed out after ${FETCH_TIMEOUT_MS / 1000}s.`);
    }
    if (err instanceof Error) throw err;
    throw new Error(`Could not reach ${url.host}.`);
  }
  clearTimeout(timer);

  if (!res.ok) {
    throw new Error(`URL returned HTTP ${res.status}.`);
  }
  const ctype = res.headers.get("content-type") ?? "";
  if (!ctype.includes("text/html") && !ctype.includes("application/xhtml")) {
    throw new Error(`Unsupported content-type: ${ctype || "unknown"}. Only HTML pages are supported.`);
  }

  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_HTML_BYTES) {
    throw new Error(`Page too large (${(buf.length / 1024 / 1024).toFixed(1)} MB).`);
  }
  const html = buf.toString("utf8");

  const $ = cheerio.load(html);
  // Strip noise
  $("script, style, noscript, nav, header, footer, aside, form, iframe, svg, button").remove();
  $("[role='navigation'], [role='banner'], [role='contentinfo']").remove();

  const docTitle = ($("title").first().text() || $("h1").first().text() || url.hostname).trim();

  // Pick the densest container: <article>, <main>, then body.
  const candidates = ["article", "main", "[role='main']", "#content", ".content", "body"];
  let bestText = "";
  for (const sel of candidates) {
    const el = $(sel).first();
    if (el.length === 0) continue;
    const t = normaliseText(el.text());
    if (t.length > bestText.length) bestText = t;
    if (bestText.length > 500) break; // first reasonable hit wins
  }

  if (!bestText) bestText = normaliseText($("body").text());
  if (!bestText) throw new Error("No readable text found on the page.");

  return { title: docTitle.slice(0, 200), text: bestText, finalUrl: res.url || url.toString() };
}

function normaliseText(s: string): string {
  return s
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
