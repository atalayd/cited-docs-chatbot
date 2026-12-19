import { Router, type IRouter } from "express";
import { requireAuth } from "../middlewares/auth";
import { quotasFor } from "../lib/quotas";
import { isStripeConfigured } from "../lib/stripe";
import { isMockMode } from "../lib/env";

const router: IRouter = Router();

router.get("/me", requireAuth, async (req, res): Promise<void> => {
  const user = req.appUser!;
  const q = quotasFor(user.plan);
  const stripeEnabled = isStripeConfigured();
  res.json({
    id: user.id,
    email: user.email,
    name: user.name,
    plan: user.plan as "free" | "pro",
    role: user.role as "user" | "admin",
    planOverrideUntil: user.planOverrideUntil?.toISOString() ?? null,
    featureFlags: user.featureFlags ?? {},
    knowledgeBaseQuota: q.knowledgeBases,
    documentQuota: q.documentsPerKb,
    monthlyMessageQuota: q.monthlyMessages,
    messagesUsedThisMonth: user.monthlyMessagesUsed,
    billingPortalAvailable: stripeEnabled && Boolean(user.stripeCustomerId),
    flags: {
      openaiMockMode: isMockMode(),
      stripeEnabled,
      streamingEnabled: true,
      backgroundIngestion: true,
    },
  });
});

export default router;
