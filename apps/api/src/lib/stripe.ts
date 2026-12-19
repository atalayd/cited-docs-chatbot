import Stripe from "stripe";
import { env } from "./env";

export { isStripeConfigured } from "./env";

export const stripe: Stripe | null = env.STRIPE_SECRET_KEY
  ? new Stripe(env.STRIPE_SECRET_KEY)
  : null;
