"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { can, requireOrgAllowNoCard as requireOrg } from "@/lib/org";
import { env } from "@/lib/env";
import { stripe } from "@/lib/billing/stripe";
import { checkoutUrl } from "@/lib/billing/checkout";
import { needsCard, parsePlan } from "@/lib/billing/plan";

/** Stripe Checkout for a plan. Plan + status are written only by the webhook, never from here. */
export async function startCheckout(form: FormData) {
  const org = await requireOrg();
  if (!can.admin(org.role)) redirect("/settings?error=" + encodeURIComponent("Only owners and admins can manage billing."));
  const plan = parsePlan(form.get("plan"));
  if (!plan) redirect("/settings");
  // Already has a live subscription (trial with card included): plan changes go through the portal.
  if (!needsCard(org, true)) return openBillingPortal();
  const url = await checkoutUrl(org, plan, "/settings?billing=cancelled");
  if (!url) redirect("/settings?error=" + encodeURIComponent("Billing isn't set up yet."));
  redirect(url);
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
