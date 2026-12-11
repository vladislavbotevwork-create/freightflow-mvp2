import "server-only";
import { createClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";
import { BRAND } from "@/lib/brand";
import type { OrgContext } from "@/lib/org";
import { trialDaysLeft, type PaidPlan } from "./plan";
import { priceIds, stripe } from "./stripe";

/**
 * Stripe Checkout URL for a plan, or null when billing isn't configured.
 * Days left on the free trial carry over, so adding a card early never shortens the trial.
 * The card is always collected (Stripe runs a $0 check on it), even when nothing is charged today.
 * Plan + status are written by the webhook and the /checkout/done return page, never from here.
 */
/** Stripe's hosted page in Ladex colors, logo and font, with a plain-English note under the button. */
function checkoutLook(trialDays: number) {
  const https = env.APP_URL.startsWith("https://");
  return {
    branding_settings: {
      display_name: BRAND.name,
      background_color: "#ffffff",
      button_color: "#1d4ed8",
      border_style: "rounded" as const,
      font_family: "inter" as const,
      ...(https ? {
        icon: { type: "url" as const, url: `${env.APP_URL}/brand/ladex-icon.png` },
        logo: { type: "url" as const, url: `${env.APP_URL}/brand/ladex-logo.png` },
      } : {}),
    },
    custom_text: {
      submit: { message: trialDays >= 1
        ? `You won't be charged today. Your plan starts after your free trial (${trialDays} day${trialDays === 1 ? "" : "s"} left). Cancel anytime from Settings.`
        : "Billed monthly. Cancel anytime from Settings." },
    },
  };
}

export async function checkoutUrl(org: OrgContext, plan: PaidPlan, cancelPath = "/settings"): Promise<string | null> {
  const price = priceIds()[plan];
  if (!price || !env.STRIPE_SECRET_KEY) return null;
  const supabase = await createClient();
  const { data: o } = await supabase.from("organizations").select("stripe_customer_id").eq("id", org.orgId).single();
  // Only a workspace still on the free trial gets trial days. Once a plan was set (even a trial
  // subscription that was later canceled), there is no second trial.
  const trialDays = org.plan === "trial" ? trialDaysLeft(org.trialEndsAt) : 0;
  const session = await stripe().checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price, quantity: 1 }],
    client_reference_id: org.orgId,
    customer: o?.stripe_customer_id ?? undefined,
    customer_email: o?.stripe_customer_id ? undefined : org.email,
    payment_method_collection: "always",
    subscription_data: {
      metadata: { org_id: org.orgId },
      ...(trialDays >= 1 ? { trial_period_days: trialDays, trial_settings: { end_behavior: { missing_payment_method: "cancel" as const } } } : {}),
    },
    metadata: { org_id: org.orgId },
    allow_promotion_codes: true,
    billing_address_collection: "auto",
    ...checkoutLook(trialDays),
    success_url: `${env.APP_URL}/checkout/done?session_id={CHECKOUT_SESSION_ID}${cancelPath.startsWith("/settings") ? "&to=settings" : ""}`,
    cancel_url: `${env.APP_URL}${cancelPath}`,
  });
  return session.url;
}
