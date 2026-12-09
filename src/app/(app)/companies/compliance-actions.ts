"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { can, requireOrg, type OrgContext } from "@/lib/org";
import { friendlyError, opt, type ActionState } from "@/lib/action";
import { parseDollars } from "@/lib/money";
import { CARRIER_DOC_TYPES, COVERAGES, TRUCK_KINDS, US_STATES, normalizeId } from "@/lib/labels";

type Supa = Awaited<ReturnType<typeof createClient>>;
const MAX_UPLOAD = 25 * 1024 * 1024;
const ALLOWED = ["application/pdf", "image/jpeg", "image/png", "image/heic", "image/webp"];

const date = z.string().trim().refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "Use a valid date").transform((v) => (v === "" ? null : v));
const reqDate = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Expiry date is required");
const uuidOpt = z.string().trim().transform((v) => (v === "" ? null : v)).refine((v) => v === null || /^[0-9a-f-]{36}$/i.test(v), "Invalid selection").nullable().optional();
const dollarsOpt = z.string().trim().optional().transform((v, ctx) => {
  if (!v) return null;
  try { return parseDollars(v); } catch { ctx.addIssue({ code: "custom", message: "Enter an amount like 1,000,000" }); return z.NEVER; }
});

const paths = (companyId: string) => { revalidatePath(`/carriers/${companyId}`); revalidatePath("/carriers"); };

function fileFrom(form: FormData): File | null {
  const f = form.get("file");
  return f instanceof File && f.size > 0 ? f : null;
}

/** Uploads a carrier file to <org>/carriers/<company>/… and records it. Returns an error message or null. */
async function storeFile(supabase: Supa, org: OrgContext, companyId: string, file: File, type: string, links: { insurance_id?: string | null; truck_id?: string | null }) {
  if (file.size > MAX_UPLOAD) return "Files must be 25 MB or smaller.";
  if (!ALLOWED.includes(file.type)) return "Upload a PDF or a photo (JPG, PNG, HEIC, WEBP).";
  const safeName = file.name.replace(/[^\w.\-]+/g, "_").slice(-100);
  const path = `${org.orgId}/carriers/${companyId}/${crypto.randomUUID()}-${safeName}`;
  const { error: ue } = await supabase.storage.from("documents").upload(path, file, { contentType: file.type, upsert: false });
  if (ue) return friendlyError(ue);
  const { error } = await supabase.from("carrier_documents").insert({
    org_id: org.orgId, company_id: companyId, type, file_name: file.name.slice(0, 200), storage_path: path,
    size_bytes: file.size, mime_type: file.type, insurance_id: links.insurance_id ?? null, truck_id: links.truck_id ?? null,
  });
  if (error) {
    await supabase.storage.from("documents").remove([path]);
    return friendlyError(error);
  }
  return null;
}

// ---------------------------------------------------------------------------
// Insurance
// ---------------------------------------------------------------------------
const insuranceSchema = z.object({
  coverage: z.enum(COVERAGES, { message: "Pick the coverage type" }),
  insurer_name: z.string().trim().min(1, "Insurance company is required").max(200),
  policy_number: opt,
  limit: dollarsOpt,
  effective_on: date,
  expires_on: reqDate,
  agent_name: opt, agent_phone: opt, agent_email: opt,
});

export async function saveInsurance(companyId: string, id: string | null, _: ActionState, form: FormData): Promise<ActionState> {
  const org = await requireOrg();
  if (!can.editCompanies(org.role)) return { error: "Your role can't edit carriers." };
  const p = insuranceSchema.safeParse(Object.fromEntries([...form.entries()].filter(([k]) => k !== "file")));
  if (!p.success) return { error: p.error.issues[0].message };
  const { limit, ...rest } = p.data;
  const row = { ...rest, limit_cents: limit };
  const supabase = await createClient();
  let policyId = id;
  if (id) {
    const { error } = await supabase.from("carrier_insurance").update(row).eq("id", id).eq("company_id", companyId);
    if (error) return { error: friendlyError(error) };
  } else {
    const { data, error } = await supabase.from("carrier_insurance").insert({ ...row, org_id: org.orgId, company_id: companyId }).select("id").single();
    if (error) return { error: friendlyError(error) };
    policyId = data.id;
  }
  const file = fileFrom(form);
  if (file) {
    const err = await storeFile(supabase, org, companyId, file, "coi", { insurance_id: policyId });
    if (err) { paths(companyId); return { error: `Policy saved, but the certificate didn't upload: ${err}` }; }
  }
  paths(companyId);
  return { ok: true, message: "Insurance saved." };
}

/** Records that someone confirmed the policy is active (e.g. called the agent or got the COI from the agent). */
export async function verifyInsurance(companyId: string, id: string, _: ActionState, form: FormData): Promise<ActionState> {
  const org = await requireOrg();
  if (!can.editCompanies(org.role)) return { error: "Your role can't edit carriers." };
  const note = String(form.get("verification_note") ?? "").trim().slice(0, 500) || null;
  const supabase = await createClient();
  const { error } = await supabase.from("carrier_insurance")
    .update({ verified_at: new Date().toISOString(), verified_by: org.userId, verification_note: note }).eq("id", id).eq("company_id", companyId);
  if (error) return { error: friendlyError(error) };
  paths(companyId);
  return { ok: true, message: "Marked as confirmed." };
}

export async function deleteInsurance(companyId: string, id: string) {
  const org = await requireOrg();
  if (!can.editCompanies(org.role)) return;
  const supabase = await createClient();
  await supabase.from("carrier_insurance").delete().eq("id", id).eq("company_id", companyId);
  paths(companyId);
}

// ---------------------------------------------------------------------------
// Trucks
// ---------------------------------------------------------------------------
const truckSchema = z.object({
  unit_number: opt,
  kind: z.enum(TRUCK_KINDS),
  equipment: opt,
  vin: z.string().optional().transform(normalizeId).refine((v) => v === null || /^[A-Z0-9]{5,17}$/.test(v), "VIN should be 17 letters and digits"),
  plate: z.string().optional().transform(normalizeId).refine((v) => v === null || v.length <= 10, "Plate is too long"),
  plate_state: z.string().trim().transform((v) => (v === "" ? null : v.toUpperCase())).refine((v) => v === null || US_STATES.includes(v), "Pick a US state").nullable().optional(),
  year: z.string().trim().transform((v) => (v === "" ? null : Number(v))).refine((v) => v === null || (Number.isInteger(v) && v >= 1950 && v <= 2100), "Year looks wrong").nullable().optional(),
  make: opt,
  insurer_name: opt,
  policy_number: opt,
  insurance_expires_on: date,
  notes: opt,
}).refine((t) => t.unit_number || t.vin || t.plate, "Enter at least a unit number, VIN or plate");

export async function saveTruck(carrierId: string, id: string | null, _: ActionState, form: FormData): Promise<ActionState> {
  const org = await requireOrg();
  if (!can.editCompanies(org.role)) return { error: "Your role can't edit carriers." };
  const p = truckSchema.safeParse(Object.fromEntries([...form.entries()].filter(([k]) => k !== "file")));
  if (!p.success) return { error: p.error.issues[0].message };
  const supabase = await createClient();
  let truckId = id;
  if (id) {
    const { error } = await supabase.from("trucks").update(p.data).eq("id", id).eq("carrier_id", carrierId);
    if (error) return { error: friendlyError(error) };
  } else {
    const { data, error } = await supabase.from("trucks").insert({ ...p.data, org_id: org.orgId, carrier_id: carrierId }).select("id").single();
    if (error) return { error: friendlyError(error) };
    truckId = data.id;
  }
  const file = fileFrom(form);
  if (file) {
    const err = await storeFile(supabase, org, carrierId, file, "truck_insurance", { truck_id: truckId });
    if (err) { paths(carrierId); return { error: `Truck saved, but the file didn't upload: ${err}` }; }
  }
  // Duplicate check: the same VIN or plate on another truck record.
  const { data: dupes } = await supabase.from("truck_duplicates").select("match_on, other_carrier_id").eq("truck_id", truckId!);
  paths(carrierId);
  if (dupes?.length) {
    const ids = [...new Set(dupes.map((d) => d.other_carrier_id))];
    const { data: cos } = await supabase.from("companies").select("id, name").in("id", ids);
    const names = ids.map((i) => (i === carrierId ? "this carrier" : cos?.find((c) => c.id === i)?.name ?? "another carrier"));
    return { ok: true, message: `Saved, but watch out: the same ${dupes.some((d) => d.match_on === "vin") ? "VIN" : "plate"} is already on ${names.join(", ")}.` };
  }
  return { ok: true, message: "Truck saved." };
}

export async function setTruckActive(carrierId: string, id: string, active: boolean) {
  const org = await requireOrg();
  if (!can.editCompanies(org.role)) return;
  const supabase = await createClient();
  await supabase.from("trucks").update({ active }).eq("id", id).eq("carrier_id", carrierId);
  paths(carrierId);
}

export async function deleteTruck(carrierId: string, id: string) {
  const org = await requireOrg();
  if (!can.admin(org.role)) return;
  const supabase = await createClient();
  await supabase.from("trucks").delete().eq("id", id).eq("carrier_id", carrierId);
  paths(carrierId);
}

// ---------------------------------------------------------------------------
// Carrier files
// ---------------------------------------------------------------------------
export async function uploadCarrierDocument(companyId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const org = await requireOrg();
  if (!can.editCompanies(org.role)) return { error: "Your role can't upload carrier files." };
  const p = z.object({ type: z.enum(CARRIER_DOC_TYPES), insurance_id: uuidOpt, truck_id: uuidOpt })
    .safeParse({ type: form.get("type"), insurance_id: form.get("insurance_id") ?? "", truck_id: form.get("truck_id") ?? "" });
  if (!p.success) return { error: "Choose a document type." };
  const file = fileFrom(form);
  if (!file) return { error: "Choose a file." };
  const supabase = await createClient();
  const err = await storeFile(supabase, org, companyId, file, p.data.type, { insurance_id: p.data.insurance_id, truck_id: p.data.truck_id });
  if (err) return { error: err };
  paths(companyId);
  return { ok: true, message: "Uploaded." };
}

export async function deleteCarrierDocument(companyId: string, id: string) {
  const org = await requireOrg();
  if (!can.admin(org.role)) return;
  const supabase = await createClient();
  const { data: doc } = await supabase.from("carrier_documents").select("storage_path").eq("id", id).eq("company_id", companyId).single();
  const { error } = await supabase.from("carrier_documents").delete().eq("id", id);
  if (!error && doc) await supabase.storage.from("documents").remove([doc.storage_path]);
  paths(companyId);
}
