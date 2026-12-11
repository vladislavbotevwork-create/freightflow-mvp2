import "server-only";
import type Stripe from "stripe";
import { createServiceClient } from "@/lib/supabase/server";
import { planForPrice } from "./plan";
import { priceIds } from "./stripe";

/**
 * Copies a Stripe subscription onto its organization (service role, bypasses RLS).
 * Used by the webhook and by the Checkout return page, so the workspace unlocks the moment
 * the card is added, even if the webhook is a few seconds behind.
 */
export async function syncSubscription(sub: Stripe.Subscription, orgId: string, deleted = false) {
  const plan = planForPrice(sub.items.data[0]?.price?.id, priceIds());
  const status = deleted ? "canceled" : sub.status;
  const { error } = await createServiceClient().from("organizations").update({
    subscription_status: status,
    stripe_subscription_id: sub.id,
    stripe_customer_id: typeof sub.customer === "string" ? sub.customer : sub.customer.id,
    ...(plan && status !== "canceled" ? { plan } : {}),
    // Stripe owns the trial end once a card is on file.
    ...(sub.trial_end ? { trial_ends_at: new Date(sub.trial_end * 1000).toISOString() } : {}),
  }).eq("id", orgId);
  if (error) throw error;
}
