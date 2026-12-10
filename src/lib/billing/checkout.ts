import "server-only";
import { createClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";
import { BRAND } from "@/lib/brand";
import type { OrgContext } from "@/lib/org";
import type { PaidPlan } from "./plan";
import { priceIds, stripe } from "./stripe";

const DAY = 86_400_000;

/**
 * Stripe Checkout URL for a plan, or null when billing isn't configured.
 * Days left on the free trial carry over, so adding a card early never shortens the trial.
 * Plan + status are written only by the webhook, never from here.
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
  const trialDays = org.plan === "trial" ? Math.floor((Date.parse(org.trialEndsAt) - Date.now()) / DAY) : 0;
  const session = await stripe().checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price, quantity: 1 }],
    client_reference_id: org.orgId,
    customer: o?.stripe_customer_id ?? undefined,
    customer_email: o?.stripe_customer_id ? undefined : org.email,
    subscription_data: { metadata: { org_id: org.orgId }, ...(trialDays >= 1 ? { trial_period_days: trialDays } : {}) },
    metadata: { org_id: org.orgId },
    allow_promotion_codes: true,
    billing_address_collection: "auto",
    ...checkoutLook(trialDays),
    success_url: `${env.APP_URL}/settings?billing=success`,
    cancel_url: `${env.APP_URL}${cancelPath}`,
  });
  return session.url;
}
