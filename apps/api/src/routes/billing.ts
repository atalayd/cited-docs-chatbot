import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, usersTable } from "@workspace/db";
import { requireAuth } from "../middlewares/auth";
import { stripe, isStripeConfigured } from "../lib/stripe";
import { env } from "../lib/env";

const router: IRouter = Router();

function appUrl(req: import("express").Request): string {
  const proto = (req.headers["x-forwarded-proto"] as string) ?? "https";
  const host = (req.headers["x-forwarded-host"] as string) ?? req.get("host") ?? "";
  return `${proto}://${host}`;
}

router.post("/billing/checkout", requireAuth, async (req, res): Promise<void> => {
  if (!stripe || !isStripeConfigured()) {
    res.status(503).json({
      error:
        "Stripe is not configured. Set STRIPE_SECRET_KEY and STRIPE_PRICE_ID_PRO.",
    });
    return;
  }
  const user = req.appUser!;
  let customerId = user.stripeCustomerId;
  if (!customerId) {
    const customer = await stripe.customers.create({
      email: user.email || undefined,
      name: user.name ?? undefined,
      metadata: { appUserId: user.id },
    });
    customerId = customer.id;
    await db
      .update(usersTable)
      .set({ stripeCustomerId: customerId })
      .where(eq(usersTable.id, user.id));
  }

  const base = appUrl(req);
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: customerId,
    line_items: [{ price: env.STRIPE_PRICE_ID_PRO!, quantity: 1 }],
    success_url: `${base}/billing/success`,
    cancel_url: `${base}/billing/cancel`,
    allow_promotion_codes: true,
    metadata: { appUserId: user.id },
  });
  res.json({ url: session.url ?? "" });
});

router.post("/billing/portal", requireAuth, async (req, res): Promise<void> => {
  if (!stripe) {
    res.status(503).json({ error: "Stripe is not configured." });
    return;
  }
  const user = req.appUser!;
  if (!user.stripeCustomerId) {
    res.status(400).json({ error: "No Stripe customer for this user yet." });
    return;
  }
  const base = appUrl(req);
  const session = await stripe.billingPortal.sessions.create({
    customer: user.stripeCustomerId,
    return_url: `${base}/settings`,
  });
  res.json({ url: session.url });
});

export default router;
