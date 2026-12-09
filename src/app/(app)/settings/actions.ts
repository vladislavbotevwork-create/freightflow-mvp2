"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";
import { can, requireOrg } from "@/lib/org";
import { friendlyError, opt, type ActionState } from "@/lib/action";
import { DOC_TYPES } from "@/lib/labels";

export async function saveOrganization(_: ActionState, form: FormData): Promise<ActionState> {
  const org = await requireOrg();
  if (!can.admin(org.role)) return { error: "Only owners and admins can change company settings." };
  const p = z.object({
    name: z.string().trim().min(2).max(120),
    mc_number: opt, dot_number: opt, address: opt, phone: opt, email: opt,
    invoice_prefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{1,10}$/, "Invoice prefix: up to 10 letters, digits or dashes"),
    default_terms_days: z.coerce.number().int().min(0, "Terms must be 0–180 days").max(180, "Terms must be 0–180 days"),
  }).safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.from("organizations").update(p.data).eq("id", org.orgId);
  if (error) return { error: friendlyError(error) };
  revalidatePath("/settings");
  return { ok: true, message: "Saved." };
}

export async function inviteMember(_: ActionState, form: FormData): Promise<ActionState> {
  const org = await requireOrg();
  const p = z.object({
    email: z.string().trim().toLowerCase().email("Enter a valid email"),
    role: z.enum(["admin", "dispatcher", "billing", "viewer"]),
  }).safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.rpc("invite_member", { p_org: org.orgId, p_email: p.data.email, p_role: p.data.role });
  if (error) {
    if (/seat limit/i.test(error.message)) return { error: "You've used every seat on your plan. Upgrade in Billing below, or remove someone first." };
    return { error: friendlyError(error) };
  }
  revalidatePath("/settings");
  return { ok: true, message: await sendInviteEmail(p.data.email, org.orgName, org.email) };
}

/**
 * The invitation row (created above under RLS) is what grants access; this only notifies.
 * Runs after invite_member succeeded, so only admins of this org with a free seat get here.
 */
async function sendInviteEmail(email: string, orgName: string, invitedBy: string): Promise<string> {
  const fallback = `Invited ${email}. Ask them to sign up with that exact email; they'll join automatically.`;
  if (!env.SUPABASE_SERVICE_ROLE_KEY) return fallback;
  const admin = createServiceClient();
  const { error } = await admin.auth.admin.inviteUserByEmail(email, {
    data: { org_name: orgName, invited_by: invitedBy },
    redirectTo: `${env.APP_URL}/account/password`,
  });
  if (!error) return `Invitation emailed to ${email}.`;
  if (/already (been )?registered|already exists/i.test(error.message)) {
    return `${email} already has an account. They'll join your company the next time they sign in.`;
  }
  console.error("invite email failed", error.message);
  return `Invited ${email}, but the email could not be sent. Ask them to sign up with that exact email.`;
}

export async function cancelInvite(id: string) {
  await requireOrg();
  const supabase = await createClient();
  await supabase.from("invitations").delete().eq("id", id);
  revalidatePath("/settings");
}

export async function changeRole(userId: string, form: FormData) {
  const org = await requireOrg();
  const role = z.enum(["admin", "dispatcher", "billing", "viewer"]).safeParse(form.get("role"));
  if (!role.success || userId === org.userId) return;
  const supabase = await createClient();
  await supabase.from("memberships").update({ role: role.data }).eq("org_id", org.orgId).eq("user_id", userId);
  revalidatePath("/settings");
}

export async function removeMember(userId: string) {
  const org = await requireOrg();
  if (userId === org.userId) return;
  const supabase = await createClient();
  await supabase.from("memberships").delete().eq("org_id", org.orgId).eq("user_id", userId);
  revalidatePath("/settings");
}

export async function saveDefaultDocRequirements(form: FormData) {
  const org = await requireOrg();
  if (!can.admin(org.role)) return;
  const types = form.getAll("doc_type").map(String).filter((t) => (DOC_TYPES as readonly string[]).includes(t));
  const supabase = await createClient();
  await supabase.from("doc_requirements").delete().eq("org_id", org.orgId).is("customer_id", null);
  if (types.length) await supabase.from("doc_requirements").insert(types.map((doc_type) => ({ org_id: org.orgId, customer_id: null, doc_type })));
  revalidatePath("/settings");
}
