import { Router, type IRouter } from "express";
import { HealthCheckResponse } from "@workspace/api-zod";
import { databaseMode } from "@workspace/db";
import { authMode, env, isMockMode } from "../lib/env";

const router: IRouter = Router();

router.get("/healthz", (_req, res) => {
  const data = HealthCheckResponse.parse({ status: "ok" });
  res.json(data);
});

/**
 * What the web app needs before it can render: which sign-in to use and
 * whether answers are real or demo. Public on purpose; it holds nothing
 * secret (a Clerk publishable key is meant for browsers).
 */
router.get("/public/config", (_req, res) => {
  res.json({
    auth: authMode(),
    clerkPublishableKey: authMode() === "clerk" ? env.CLERK_PUBLISHABLE_KEY : null,
    demoAnswers: isMockMode(),
    database: databaseMode,
  });
});

export default router;
