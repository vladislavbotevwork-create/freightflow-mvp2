"use server";
import { z } from "zod";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { parsePlan } from "@/lib/billing/plan";
import { friendlyError, type ActionState } from "@/lib/action";

export async function createOrganization(_: ActionState, form: FormData): Promise<ActionState> {
  const p = z.object({
    name: z.string().trim().min(2, "Enter your company name").max(120),
    mc: z.string().trim().regex(/^\d{0,8}$/, "MC number is digits only").optional(),
  }).safeParse({ name: form.get("name"), mc: form.get("mc") ?? "" });
  if (!p.success) return { error: p.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_organization", { p_name: p.data.name, p_mc: p.data.mc || null });
  if (error) return { error: friendlyError(error) };
  // Picked a plan on the pricing page → straight to checkout (it falls back to the trial if billing is off).
  const { data: u } = await supabase.auth.getUser();
  const plan = parsePlan(u.user?.user_metadata?.plan);
  redirect(plan ? `/checkout?plan=${plan}` : "/dashboard?welcome=1");
}
