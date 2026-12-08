"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { can, requireOrg } from "@/lib/org";
import { env } from "@/lib/env";
import { priceIds, stripe } from "@/lib/billing/stripe";

/** Stripe Checkout for a plan. Plan + status are written only by the webhook, never from here. */
export async function startCheckout(form: FormData) {
  const org = await requireOrg();
  if (!can.admin(org.role)) redirect("/settings?error=" + encodeURIComponent("Only owners and admins can manage billing."));
  const plan = z.enum(["starter", "team", "business"]).parse(form.get("plan"));
  const price = priceIds()[plan];
  if (!price) redirect("/settings?error=" + encodeURIComponent("Billing isn't set up yet."));
  const supabase = await createClient();
  const { data: o } = await supabase.from("organizations").select("stripe_customer_id").eq("id", org.orgId).single();
  const session = await stripe().checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price, quantity: 1 }],
    client_reference_id: org.orgId,
    customer: o?.stripe_customer_id ?? undefined,
    customer_email: o?.stripe_customer_id ? undefined : org.email,
    subscription_data: { metadata: { org_id: org.orgId } },
    metadata: { org_id: org.orgId },
    allow_promotion_codes: true,
    success_url: `${env.APP_URL}/settings?billing=success`,
    cancel_url: `${env.APP_URL}/settings?billing=cancelled`,
  });
  redirect(session.url!);
}

export async function openBillingPortal() {
  const org = await requireOrg();
  if (!can.admin(org.role)) redirect("/settings");
  const supabase = await createClient();
  const { data: o } = await supabase.from("organizations").select("stripe_customer_id").eq("id", org.orgId).single();
  if (!o?.stripe_customer_id) redirect("/settings?error=" + encodeURIComponent("No subscription yet. Pick a plan first."));
  const session = await stripe().billingPortal.sessions.create({ customer: o.stripe_customer_id, return_url: `${env.APP_URL}/settings` });
  redirect(session.url);
}
