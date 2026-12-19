/**
 * Centralised environment loader.
 *
 * Every `process.env.*` read on the API server should funnel through this
 * module so we have a single, typed, validated source of truth. The loader
 * uses zod to parse a small set of required vars and a larger set of optional
 * ones, and exposes a handful of `isXConfigured()` helpers plus an
 * `isMockMode()` flag the rest of the codebase can branch on.
 *
 * The OPENAI_API_KEY can be updated at runtime via `setOpenAIKey()` — this
 * is used by the in-app "Connect OpenAI" setup flow so a freshly supplied
 * key takes effect without restarting the server. All other vars are loaded
 * once at boot.
 *
 * Keep this module side-effect-free apart from the one-time parse and the
 * single warning logger call: it is imported eagerly from app.ts, routes,
 * and other libs.
 */

import { z } from "zod";
import { logger } from "./logger";

const EnvSchema = z.object({
  // Runtime
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
  PORT: z.string().min(1).default("3501"),
  LOG_LEVEL: z.string().optional(),

  // Postgres with pgvector. When unset the server runs an embedded,
  // in-memory Postgres (PGlite) instead. See lib/db.
  DATABASE_URL: z.string().optional(),

  // Clerk sign-in. Set both to use Clerk; leave both unset for the local
  // single-user demo login.
  CLERK_PUBLISHABLE_KEY: z.string().optional(),
  CLERK_SECRET_KEY: z.string().optional(),

  // Comma-separated emails that get the admin role on sign-in.
  ADMIN_EMAILS: z.string().optional(),

  // CORS allow-list, comma separated. Empty in dev — see app.ts fallback.
  CORS_ALLOWED_ORIGINS: z.string().optional(),

  // Number of trusted reverse-proxy hops in front of this server. Used by
  // Express's `trust proxy` so per-IP rate limits can't be bypassed via
  // forged X-Forwarded-For headers. Defaults to 1 (one edge proxy; the Vite
  // dev proxy counts as one locally). Bump only if the deployment chain
  // genuinely has more hops.
  TRUSTED_PROXY_HOPS: z.string().optional(),

  // OpenAI — when missing the server runs in mock mode. Mutable at runtime
  // via setOpenAIKey() so the in-app connect flow can swap it in.
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_CHAT_MODEL: z.string().default("gpt-4o-mini"),

  // Stripe — when missing, billing endpoints return 503.
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_PRICE_ID_PRO: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),

  // Resend — when missing, transactional email is silently skipped.
  RESEND_API_KEY: z.string().optional(),
  RESEND_FROM_EMAIL: z.string().email().optional().or(z.literal("")),
});

export type AppEnv = z.infer<typeof EnvSchema>;

function loadEnv(): AppEnv {
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map(
        (i: { path: (string | number)[]; message: string }) =>
          `  - ${i.path.join(".")}: ${i.message}`,
      )
      .join("\n");
    throw new Error(
      `Invalid or missing environment variables:\n${issues}\n\n` +
        `See .env.example in the repository root for the full list.`,
    );
  }
  return parsed.data;
}

export const env: AppEnv = loadEnv();

if (Boolean(env.CLERK_PUBLISHABLE_KEY) !== Boolean(env.CLERK_SECRET_KEY)) {
  throw new Error(
    "Set both CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY to use Clerk sign-in, " +
      "or leave both unset to use the local demo login.",
  );
}

/**
 * "local" means no Clerk keys: every request is the same demo user, so the
 * app can be explored without creating an account anywhere.
 */
export function authMode(): "clerk" | "local" {
  return env.CLERK_SECRET_KEY ? "clerk" : "local";
}

export function adminEmails(): Set<string> {
  return new Set(
    (env.ADMIN_EMAILS ?? "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

// --- Feature flags (single source of truth used across routes/libs) -------

export function isOpenAIConfigured(): boolean {
  return Boolean(env.OPENAI_API_KEY);
}

export function isStripeConfigured(): boolean {
  return Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_PRICE_ID_PRO);
}

export function isStripeWebhookConfigured(): boolean {
  return Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET);
}

export function isResendConfigured(): boolean {
  return Boolean(env.RESEND_API_KEY && env.RESEND_FROM_EMAIL);
}

/**
 * True when there is no OpenAI key. Embeddings then come from a local
 * word-hashing embedder and answers are quoted straight from the matching
 * passages, so the whole app can be used without a key.
 *
 * Implemented as a function (not a const) because OPENAI_API_KEY can be
 * supplied at runtime via the in-app "Connect OpenAI" flow.
 */
export function isMockMode(): boolean {
  return !isOpenAIConfigured();
}

/**
 * Listeners notified whenever OPENAI_API_KEY changes at runtime so dependent
 * modules (e.g. the lazy OpenAI client) can drop their cached state.
 */
const openAIKeyListeners = new Set<() => void>();

export function onOpenAIKeyChange(listener: () => void): () => void {
  openAIKeyListeners.add(listener);
  return () => openAIKeyListeners.delete(listener);
}

/**
 * Update the runtime OPENAI_API_KEY. Used by the in-app "Connect OpenAI"
 * setup flow so a freshly supplied (and validated) key takes effect without
 * a server restart. Mutates `env.OPENAI_API_KEY` and `process.env` so any
 * code paths that re-read either source pick up the new value, then notifies
 * registered listeners.
 *
 * Pass an empty string (or undefined) to clear the key and revert to mock
 * mode.
 */
export function setOpenAIKey(key: string | undefined): void {
  const trimmed = key?.trim() ?? "";
  if (trimmed) {
    env.OPENAI_API_KEY = trimmed;
    process.env.OPENAI_API_KEY = trimmed;
  } else {
    env.OPENAI_API_KEY = undefined;
    delete process.env.OPENAI_API_KEY;
  }
  for (const listener of openAIKeyListeners) {
    try {
      listener();
    } catch (err) {
      logger.warn({ err }, "OPENAI_API_KEY listener threw");
    }
  }
}

if (isMockMode()) {
  logger.info(
    "OPENAI_API_KEY is not set, so search matches keywords and answers quote " +
      "the documents. Set it in .env or paste a key in Settings to use OpenAI.",
  );
}
