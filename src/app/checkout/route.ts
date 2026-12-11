import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { can, requireOrgAllowNoCard } from "@/lib/org";
import { checkoutUrl } from "@/lib/billing/checkout";
import { parsePlan } from "@/lib/billing/plan";

/** Short path from the pricing page: plan picked → account → workspace → Stripe (card required). */
export async function GET(req: NextRequest) {
  const plan = parsePlan(req.nextUrl.searchParams.get("plan"));
  const org = await requireOrgAllowNoCard();
  if (!plan || !can.admin(org.role)) redirect("/start");
  // Billing not connected yet: /start sends people on to the app.
  const url = await checkoutUrl(org, plan, `/start?plan=${plan}`).catch((e) => { console.error("checkout failed", e); return null; });
  redirect(url ?? `/start?plan=${plan}&error=checkout`);
}
