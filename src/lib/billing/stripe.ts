import "server-only";
import Stripe from "stripe";
import { env } from "@/lib/env";
import type { PaidPlan } from "./plan";

let client: Stripe | null = null;

export function stripeConfigured(): boolean {
  return Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_PRICE_STARTER && env.STRIPE_PRICE_TEAM && env.STRIPE_PRICE_BUSINESS);
}

export function stripe(): Stripe {
  if (!env.STRIPE_SECRET_KEY) throw new Error("Billing isn't set up yet (STRIPE_SECRET_KEY is missing).");
  client ??= new Stripe(env.STRIPE_SECRET_KEY);
  return client;
}

export function priceIds(): Partial<Record<PaidPlan, string>> {
  return { starter: env.STRIPE_PRICE_STARTER, team: env.STRIPE_PRICE_TEAM, business: env.STRIPE_PRICE_BUSINESS };
}
