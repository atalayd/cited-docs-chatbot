import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import { clerkMiddleware } from "@clerk/express";
import router from "./routes";
import billingWebhookRouter from "./routes/billingWebhook";
import { authMode, env } from "./lib/env";
import { logger } from "./lib/logger";

const app: Express = express();

// Behind exactly one trusted reverse proxy (an edge proxy in production, the
// Vite dev proxy locally). We MUST NOT use `trust proxy: true` here: that
// trusts every hop in `X-Forwarded-For`, which lets a remote attacker spoof
// their source IP by prepending their own forwarded entry, directly
// defeating the per-IP rate-limit middleware.
//
// Trusting 1 hop tells Express to take the last (rightmost) value in
// `X-Forwarded-For` as `req.ip`, which is the IP the trusted proxy itself
// observed and inserted. If the deployment puts more than one proxy in
// front of this app, bump this number to match the real hop count (do NOT
// switch back to `true`).
const TRUSTED_PROXY_HOPS = Number(env.TRUSTED_PROXY_HOPS ?? "1");
app.set("trust proxy", TRUSTED_PROXY_HOPS);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return { statusCode: res.statusCode };
      },
    },
  }),
);

// Stripe webhook needs raw body — mount before json parser.
app.use("/api/billing/webhook", billingWebhookRouter);

// Restrict CORS to trusted origins. CORS_ALLOWED_ORIGINS is a comma-separated
// allow-list (e.g. "https://app.example.com,https://example.com"); when unset
// we fall back to reflecting the request origin in development only.
const allowedOrigins: string[] = (env.CORS_ALLOWED_ORIGINS ?? "")
  .split(",")
  .map((o: string) => o.trim())
  .filter((o: string) => o.length > 0);
app.use(
  cors({
    credentials: true,
    origin(origin, cb) {
      // Same-origin / curl / server-to-server requests have no Origin header.
      if (!origin) return cb(null, true);
      if (allowedOrigins.length === 0) {
        if (env.NODE_ENV !== "production") return cb(null, true);
        return cb(new Error("CORS: no allowed origins configured"));
      }
      if (allowedOrigins.includes(origin)) return cb(null, true);
      return cb(new Error(`CORS: origin ${origin} is not allowed`));
    },
  }),
);
app.use(express.json({ limit: "5mb" }));
app.use(express.urlencoded({ extended: true }));

if (authMode() === "clerk") {
  app.use(clerkMiddleware());
}

app.use("/api", router);

// After `pnpm build`, the same server also serves the web app, so
// `pnpm start` runs everything on one port.
const webDist = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../web/dist/public",
);
if (existsSync(webDist)) {
  app.use(express.static(webDist));
  app.use((req, res, next) => {
    if (req.method !== "GET" || req.path.startsWith("/api")) return next();
    res.sendFile(path.join(webDist, "index.html"));
  });
}

export default app;
