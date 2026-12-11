import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { requireOrgAllowNoCard } from "@/lib/org";
import { stripe } from "@/lib/billing/stripe";
import { syncSubscription } from "@/lib/billing/sync";

/**
 * Stripe Checkout sends people here after the card is added. We read the session straight from
 * Stripe and unlock the workspace right away instead of waiting for the webhook.
 */
export async function GET(req: NextRequest) {
  const org = await requireOrgAllowNoCard();
  const id = req.nextUrl.searchParams.get("session_id") ?? "";
  const toSettings = req.nextUrl.searchParams.get("to") === "settings";
  let ok = false;
  if (/^cs_[A-Za-z0-9_]+$/.test(id)) {
    try {
      const s = await stripe().checkout.sessions.retrieve(id, { expand: ["subscription"] });
      const sub = s.subscription;
      // Only ever unlock the workspace this session was opened for.
      if (s.client_reference_id === org.orgId && s.status === "complete" && sub && typeof sub !== "string") {
        await syncSubscription(sub, org.orgId);
        ok = true;
      }
    } catch (e) {
      console.error("checkout return sync failed", e); // the webhook still catches up
    }
  }
  if (toSettings) redirect("/settings?billing=success");
  redirect(ok ? "/loads" : "/start?pending=1");
}
