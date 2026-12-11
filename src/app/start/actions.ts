"use server";
import { redirect } from "next/navigation";
import { can, requireOrgAllowNoCard } from "@/lib/org";
import { checkoutUrl } from "@/lib/billing/checkout";
import { parsePlan } from "@/lib/billing/plan";

/** Opens Stripe Checkout so the workspace puts a card on file and starts its free trial. */
export async function startTrial(form: FormData) {
  const org = await requireOrgAllowNoCard();
  if (!can.admin(org.role)) redirect("/start");
  const plan = parsePlan(form.get("plan")) ?? "team";
  const url = await checkoutUrl(org, plan, `/start?plan=${plan}`).catch((e) => { console.error("checkout failed", e); return null; });
  redirect(url ?? `/start?plan=${plan}&error=checkout`);
}
