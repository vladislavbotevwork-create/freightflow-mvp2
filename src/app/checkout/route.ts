import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { can, requireOrg } from "@/lib/org";
import { checkoutUrl } from "@/lib/billing/checkout";
import { parsePlan } from "@/lib/billing/plan";

/** Short path from the pricing page: plan picked → account → workspace → Stripe. */
export async function GET(req: NextRequest) {
  const plan = parsePlan(req.nextUrl.searchParams.get("plan"));
  const org = await requireOrg();
  if (!plan || !can.admin(org.role)) redirect("/dashboard");
  // Billing not connected yet: the free trial simply continues.
  const url = await checkoutUrl(org, plan, "/dashboard?welcome=1").catch(() => null);
  redirect(url ?? "/dashboard?welcome=1");
}
