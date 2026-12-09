"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { can, requireOrg } from "@/lib/org";
import { friendlyError, opt, type ActionState } from "@/lib/action";
import { CUSTOMER_CATEGORIES, DOC_TYPES, LEAD_SOURCES, RELATIONSHIP_STATUSES, US_STATES } from "@/lib/labels";
import { parseDollars } from "@/lib/money";
import { FmcsaNotConfigured, lookupCarrier } from "@/lib/fmcsa";

const digits = z.string().trim().transform((v) => v.replace(/^(MC|DOT)[-\s#]*/i, "").replace(/\D/g, "")).transform((v) => (v === "" ? null : v))
  .refine((v) => v === null || v.length <= 8, "MC and DOT numbers are up to 8 digits").nullable().optional();
const stateOpt = z.string().trim().transform((v) => (v === "" ? null : v.toUpperCase()))
  .refine((v) => v === null || US_STATES.includes(v), "Pick a US state").nullable().optional();

const companySchema = z.object({
  type: z.enum(["customer", "carrier", "both"]),
  name: z.string().trim().min(1, "Name is required").max(200),
  mc_number: digits, dot_number: digits,
  address: opt, city: opt, state: stateOpt, phone: opt,
  email: z.string().trim().transform((v) => (v === "" ? null : v.toLowerCase())).refine((v) => v === null || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), "Enter a valid email").nullable().optional(),
  payment_terms_days: z.string().trim().transform((v) => (v === "" ? null : Number(v))).refine((v) => v === null || (Number.isInteger(v) && v >= 0 && v <= 180), "Terms must be 0–180 days").nullable().optional(),
  notes: opt,
  zip: z.string().trim().transform((v) => (v === "" ? null : v)).refine((v) => v === null || /^\d{5}(-\d{4})?$/.test(v), "ZIP must be 5 digits (or ZIP+4)").nullable().optional(),
  website: opt,
  category: z.string().trim().transform((v) => (v === "" ? null : v)).refine((v) => v === null || (CUSTOMER_CATEGORIES as readonly string[]).includes(v), "Pick a customer type").nullable().optional(),
  lead_source: z.string().trim().transform((v) => (v === "" ? null : v)).refine((v) => v === null || (LEAD_SOURCES as readonly string[]).includes(v), "Pick where they came from").nullable().optional(),
  lead_source_detail: z.string().trim().max(2000).transform((v) => (v === "" ? null : v)).nullable().optional(),
  relationship_status: z.enum(RELATIONSHIP_STATUSES).optional(),
  account_owner_id: z.string().trim().transform((v) => (v === "" ? null : v)).refine((v) => v === null || /^[0-9a-f-]{36}$/i.test(v), "Pick a team member").nullable().optional(),
  credit_limit: z.string().trim().optional().transform((v, ctx) => {
    if (!v) return null;
    try { return parseDollars(v); } catch { ctx.addIssue({ code: "custom", message: "Enter a credit limit like 25,000" }); return z.NEVER; }
  }),
});

const base = (type: string) => (type === "carrier" ? "/carriers" : "/customers");

export async function saveCompany(id: string | null, _: ActionState, form: FormData): Promise<ActionState> {
  const org = await requireOrg();
  if (!can.editCompanies(org.role)) return { error: "Your role can't edit companies." };
  const p = companySchema.safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues[0].message };
  const { credit_limit, ...fields } = p.data;
  const row = { ...fields, credit_limit_cents: credit_limit };
  const supabase = await createClient();
  if (id) {
    const { error } = await supabase.from("companies").update(row).eq("id", id);
    if (error) return { error: friendlyError(error) };
    revalidatePath(`${base(p.data.type)}/${id}`);
    revalidatePath(base(p.data.type));
    return { ok: true, message: "Saved." };
  }
  const { data, error } = await supabase.from("companies").insert({ ...row, org_id: org.orgId }).select("id").single();
  if (error) return { error: friendlyError(error) };
  redirect(`${base(p.data.type)}/${data.id}`);
}

export async function deleteCompany(id: string, type: string) {
  const org = await requireOrg();
  if (!can.admin(org.role)) return;
  const supabase = await createClient();
  const { error } = await supabase.from("companies").delete().eq("id", id);
  if (error) redirect(`${base(type)}/${id}?error=${encodeURIComponent("This company has loads or invoices, so it can't be deleted.")}`);
  redirect(base(type));
}

export async function addContact(companyId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const org = await requireOrg();
  const p = z.object({ name: z.string().trim().min(1, "Contact name is required"), title: opt, email: opt, phone: opt }).safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.from("contacts").insert({ ...p.data, org_id: org.orgId, company_id: companyId });
  if (error) return { error: friendlyError(error) };
  revalidatePath("/customers/" + companyId);
  revalidatePath("/carriers/" + companyId);
  return { ok: true };
}

export async function deleteContact(contactId: string, companyId: string) {
  await requireOrg();
  const supabase = await createClient();
  await supabase.from("contacts").delete().eq("id", contactId);
  revalidatePath("/customers/" + companyId);
  revalidatePath("/carriers/" + companyId);
}

/** Customer-specific required documents. Empty selection = fall back to the company default. */
export async function saveCustomerDocRequirements(customerId: string, form: FormData) {
  const org = await requireOrg();
  if (!can.admin(org.role)) return;
  const types = form.getAll("doc_type").map(String).filter((t) => (DOC_TYPES as readonly string[]).includes(t));
  const supabase = await createClient();
  await supabase.from("doc_requirements").delete().eq("customer_id", customerId);
  if (types.length) await supabase.from("doc_requirements").insert(types.map((doc_type) => ({ org_id: org.orgId, customer_id: customerId, doc_type })));
  revalidatePath("/customers/" + customerId);
}

export async function checkCarrierFmcsa(companyId: string, _prev: ActionState): Promise<ActionState> {
  const org = await requireOrg();
  if (!can.editLoads(org.role)) return { error: "Your role can't run carrier checks." };
  const supabase = await createClient();
  const { data: co } = await supabase.from("companies").select("mc_number, dot_number").eq("id", companyId).single();
  if (!co?.mc_number && !co?.dot_number) return { error: "Add the carrier's MC or DOT number first." };
  try {
    const found = await lookupCarrier({ dot: co.dot_number, mc: co.mc_number });
    if (!found) return { error: "FMCSA has no record for that number. Double-check the MC/DOT." };
    const { error } = await supabase.from("carrier_snapshots").insert({
      org_id: org.orgId, company_id: companyId, ...found.snapshot, raw: found.raw as object,
    });
    if (error) return { error: friendlyError(error) };
    if (!co.dot_number && found.snapshot.dot_number) await supabase.from("companies").update({ dot_number: found.snapshot.dot_number }).eq("id", companyId);
    revalidatePath("/carriers/" + companyId);
    return { ok: true, message: "FMCSA check saved." };
  } catch (e) {
    return { error: e instanceof FmcsaNotConfigured ? e.message : friendlyError(e) };
  }
}
