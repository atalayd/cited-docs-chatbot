import express, { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, usersTable } from "@workspace/db";
import { stripe } from "../lib/stripe";
import { sendEmail, isResendConfigured } from "../lib/resend";
import { env } from "../lib/env";

const router: IRouter = Router();

router.post(
  "/",
  express.raw({ type: "application/json" }),
  async (req, res): Promise<void> => {
    if (!stripe) {
      res.status(503).send("stripe-disabled");
      return;
    }
    const sig = req.headers["stripe-signature"];
    const secret = env.STRIPE_WEBHOOK_SECRET;
    if (!sig || !secret) {
      res.status(400).send("Missing signature or webhook secret");
      return;
    }
    let event;
    try {
      event = stripe.webhooks.constructEvent(req.body as Buffer, sig, secret);
    } catch (err) {
      req.log.warn({ err }, "Stripe webhook signature failed");
      res.status(400).send("invalid signature");
      return;
    }

    try {
      switch (event.type) {
        case "checkout.session.completed": {
          const session = event.data.object as import("stripe").Stripe.Checkout.Session;
          const userId = session.metadata?.appUserId;
          if (userId) {
            await db
              .update(usersTable)
              .set({
                plan: "pro",
                stripeCustomerId: (session.customer as string) ?? undefined,
                stripeSubscriptionId: (session.subscription as string) ?? undefined,
                subscriptionStatus: "active",
              })
              .where(eq(usersTable.id, userId));
            const [user] = await db
              .select()
              .from(usersTable)
              .where(eq(usersTable.id, userId));
            if (user?.email && isResendConfigured()) {
              await sendEmail({
                to: user.email,
                subject: "Your Cited Docs Chatbot account is on Pro",
                html: `<p>Hi ${user.name ?? "there"},</p><p>Thanks for upgrading. Your account now has the Pro limits: 50 knowledge bases, 200 documents in each and 10,000 messages a month.</p>`,
              });
            }
          }
          break;
        }
        case "customer.subscription.updated":
        case "customer.subscription.deleted": {
          const sub = event.data.object as import("stripe").Stripe.Subscription;
          const customerId = sub.customer as string;
          const status = sub.status;
          const plan = ["active", "trialing", "past_due"].includes(status) ? "pro" : "free";
          await db
            .update(usersTable)
            .set({
              plan,
              subscriptionStatus: status,
              stripeSubscriptionId: sub.id,
            })
            .where(eq(usersTable.stripeCustomerId, customerId));
          break;
        }
        default:
          break;
      }
    } catch (err) {
      req.log.error({ err, type: event.type }, "Failed to handle stripe event");
    }

    res.json({ received: true });
  },
);

export default router;
