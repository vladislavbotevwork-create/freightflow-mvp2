import type Stripe from "stripe";
import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { createServiceClient } from "@/lib/supabase/server";
import { planForPrice } from "@/lib/billing/plan";
import { priceIds, stripe } from "@/lib/billing/stripe";

export const runtime = "nodejs";

// The only place that writes organizations.plan / subscription_status / stripe_* (service role, bypasses RLS).
export async function POST(req: Request) {
  if (!env.STRIPE_WEBHOOK_SECRET) return NextResponse.json({ error: "webhook not configured" }, { status: 503 });
  const sig = req.headers.get("stripe-signature");
  if (!sig) return NextResponse.json({ error: "missing signature" }, { status: 400 });
  let event: Stripe.Event;
  try {
    event = await stripe().webhooks.constructEventAsync(await req.text(), sig, env.STRIPE_WEBHOOK_SECRET);
  } catch {
    return NextResponse.json({ error: "bad signature" }, { status: 400 });
  }

  const db = createServiceClient();
  try {
    if (event.type === "checkout.session.completed") {
      const s = event.data.object;
      const orgId = s.client_reference_id ?? s.metadata?.org_id;
      if (orgId && typeof s.customer === "string") {
        const { error } = await db.from("organizations").update({
          stripe_customer_id: s.customer,
          stripe_subscription_id: typeof s.subscription === "string" ? s.subscription : null,
        }).eq("id", orgId);
        if (error) throw error;
      }
    } else if (event.type === "customer.subscription.created" || event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
      const sub = event.data.object;
      const orgId = sub.metadata?.org_id;
      if (!orgId) return NextResponse.json({ received: true, ignored: "no org_id metadata" });
      const plan = planForPrice(sub.items.data[0]?.price?.id, priceIds());
      const status = event.type === "customer.subscription.deleted" ? "canceled" : sub.status;
      const { error } = await db.from("organizations").update({
        subscription_status: status,
        stripe_subscription_id: sub.id,
        stripe_customer_id: typeof sub.customer === "string" ? sub.customer : sub.customer.id,
        ...(plan && status !== "canceled" ? { plan } : {}),
      }).eq("id", orgId);
      if (error) throw error;
    }
  } catch (e) {
    console.error("stripe webhook failed", event.type, e);
    return NextResponse.json({ error: "handler failed" }, { status: 500 }); // Stripe retries
  }
  return NextResponse.json({ received: true });
}
