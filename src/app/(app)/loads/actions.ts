"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { can, requireOrg } from "@/lib/org";
import { parseDollars } from "@/lib/money";
import { friendlyError, opt, type ActionState } from "@/lib/action";
import { CHARGE_KINDS, DOC_TYPES, MANUAL_STATUSES, US_STATES, WAREHOUSE_SERVICES } from "@/lib/labels";

const state = z.enum(US_STATES as [string, ...string[]]);
const dollars = z.string().trim().transform((v, ctx) => {
  if (v === "") return null;
  try { return parseDollars(v); } catch { ctx.addIssue({ code: "custom", message: "Enter an amount like 3600 or 3,600.00" }); return z.NEVER; }
});
const dt = z.string().trim().transform((v) => (v ? new Date(v).toISOString() : null));
const uuidOpt = z.string().trim().transform((v) => (v === "" ? null : v)).refine((v) => v === null || /^[0-9a-f-]{36}$/i.test(v), "Pick a team member").nullable().optional();
const people = z.object({ main_dispatcher_id: uuidOpt, rep_user_id: uuidOpt, carrier_booked_by_id: uuidOpt });
const ids = (form: FormData, key: string) => [...new Set(form.getAll(key).map(String).filter((v) => /^[0-9a-f-]{36}$/i.test(v)))];

/** Makes the load's responsible dispatchers exactly `wanted` (plus the main dispatcher). */
async function syncDispatchers(supabase: Awaited<ReturnType<typeof createClient>>, orgId: string, loadId: string, wanted: string[], main: string | null) {
  const want = new Set(wanted);
  if (main) want.add(main);
  const { data: cur } = await supabase.from("load_dispatchers").select("user_id").eq("load_id", loadId);
  const have = new Set((cur ?? []).map((r) => r.user_id));
  const remove = [...have].filter((u) => !want.has(u));
  const add = [...want].filter((u) => !have.has(u));
  if (remove.length) {
    const { error } = await supabase.from("load_dispatchers").delete().eq("load_id", loadId).in("user_id", remove);
    if (error) throw error;
  }
  if (add.length) {
    const { error } = await supabase.from("load_dispatchers").insert(add.map((user_id) => ({ org_id: orgId, load_id: loadId, user_id })));
    if (error) throw error;
  }
}

async function companyIdFor(supabase: Awaited<ReturnType<typeof createClient>>, orgId: string, type: "customer" | "carrier", id: string | null, newName: string | null) {
  if (id) return id;
  if (!newName) return null;
  const { data, error } = await supabase.from("companies").insert({ org_id: orgId, type, name: newName }).select("id").single();
  if (error) throw error;
  return data.id as string;
}

export async function createLoad(_: ActionState, form: FormData): Promise<ActionState> {
  const org = await requireOrg();
  const p = z.object({
    customer_id: opt, new_customer: opt, carrier_id: opt, new_carrier: opt,
    equipment: opt, commodity: opt, customer_ref: opt,
    pickup_city: z.string().trim().min(1, "Pickup city is required"), pickup_state: state,
    pickup_at: dt, delivery_city: z.string().trim().min(1, "Delivery city is required"), delivery_state: state, delivery_at: dt,
    pickup_ref: opt, delivery_ref: opt,
    customer_rate: dollars, carrier_rate: dollars,
  }).and(people).safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues[0].message };
  const d = p.data;
  if (!d.customer_id && !d.new_customer) return { error: "Choose a customer or type a new customer name." };
  const supabase = await createClient();
  try {
    const customer_id = await companyIdFor(supabase, org.orgId, "customer", d.customer_id ?? null, d.new_customer ?? null);
    const carrier_id = await companyIdFor(supabase, org.orgId, "carrier", d.carrier_id ?? null, d.new_carrier ?? null);
    const { data: load, error } = await supabase.from("loads").insert({
      org_id: org.orgId, customer_id, carrier_id, equipment: d.equipment, commodity: d.commodity,
      customer_ref: d.customer_ref, status: carrier_id ? "booked" : "quoted",
      rep_user_id: d.rep_user_id ?? null, main_dispatcher_id: d.main_dispatcher_id ?? null,
      carrier_booked_by_id: carrier_id ? (d.carrier_booked_by_id ?? null) : null,
    }).select("id").single();
    if (error) throw error;
    await syncDispatchers(supabase, org.orgId, load.id, ids(form, "dispatchers"), d.main_dispatcher_id ?? null);
    const { error: se } = await supabase.from("stops").insert([
      { org_id: org.orgId, load_id: load.id, seq: 1, type: "pickup", city: d.pickup_city, state: d.pickup_state, window_start: d.pickup_at, reference_number: d.pickup_ref ?? null },
      { org_id: org.orgId, load_id: load.id, seq: 2, type: "delivery", city: d.delivery_city, state: d.delivery_state, window_start: d.delivery_at, reference_number: d.delivery_ref ?? null },
    ]);
    if (se) throw se;
    const charges = [
      d.customer_rate != null && { org_id: org.orgId, load_id: load.id, side: "customer", kind: "linehaul", amount_cents: d.customer_rate },
      d.carrier_rate != null && { org_id: org.orgId, load_id: load.id, side: "carrier", kind: "linehaul", amount_cents: d.carrier_rate },
    ].filter(Boolean);
    if (charges.length) {
      const { error: ce } = await supabase.from("load_charges").insert(charges);
      if (ce) throw ce;
    }
    revalidatePath("/loads");
    redirect(`/loads/${load.id}`);
  } catch (e) {
    if ((e as { digest?: string })?.digest?.startsWith("NEXT_REDIRECT")) throw e;
    return { error: friendlyError(e) };
  }
}

export async function updateLoadDetails(loadId: string, _: ActionState, form: FormData): Promise<ActionState> {
  await requireOrg();
  const p = z.object({
    customer_id: opt, carrier_id: opt, equipment: opt, commodity: opt,
    weight_lbs: z.string().trim().transform((v) => (v ? Number(v) : null)).pipe(z.number().int().min(0).max(200000).nullable()),
    customer_ref: opt, po_number: opt, bol_number: opt, pro_number: opt, notes: opt, truck_id: uuidOpt,
  }).safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.from("loads").update(p.data).eq("id", loadId);
  if (error) return { error: friendlyError(error) };
  revalidatePath(`/loads/${loadId}`);
  return { ok: true, message: "Saved." };
}

/** Who sold it, who booked the truck, main dispatcher and everyone responsible. */
export async function updateLoadPeople(loadId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const org = await requireOrg();
  if (!can.editLoads(org.role)) return { error: "Your role can't change who is on a load." };
  const p = people.safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues[0].message };
  const supabase = await createClient();
  try {
    const { error } = await supabase.from("loads").update(p.data).eq("id", loadId);
    if (error) throw error;
    await syncDispatchers(supabase, org.orgId, loadId, ids(form, "dispatchers"), p.data.main_dispatcher_id ?? null);
  } catch (e) {
    return { error: friendlyError(e) };
  }
  revalidatePath(`/loads/${loadId}`);
  revalidatePath("/loads");
  return { ok: true, message: "Saved." };
}

export async function setStatus(loadId: string, form: FormData) {
  await requireOrg();
  const status = z.enum(MANUAL_STATUSES as [string, ...string[]]).parse(form.get("status"));
  const supabase = await createClient();
  const { error } = await supabase.from("loads").update({ status }).eq("id", loadId);
  if (error) throw new Error(friendlyError(error));
  if (status === "delivered") {
    const { data: stops } = await supabase.from("stops").select("id, type, seq, actual_at").eq("load_id", loadId).order("seq");
    const last = (stops ?? []).filter((s) => s.type === "delivery").pop();
    if (last && !last.actual_at) await supabase.from("stops").update({ actual_at: new Date().toISOString() }).eq("id", last.id);
  }
  revalidatePath(`/loads/${loadId}`);
  revalidatePath("/loads");
}

export async function addCharge(loadId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const org = await requireOrg();
  const side = z.enum(["customer", "carrier", "other"]).safeParse(form.get("side"));
  if (!side.success) return { error: "Choose who pays." };
  const p = z.object({
    kind: z.enum(CHARGE_KINDS[side.data] as unknown as [string, ...string[]]),
    amount: dollars.pipe(z.number({ message: "Enter an amount" })),
    description: opt,
  }).safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues[0].message };
  if (p.data.amount < 0 && p.data.kind !== "adjustment") return { error: "Only adjustments can be negative." };
  const supabase = await createClient();
  const { error } = await supabase.from("load_charges").insert({
    org_id: org.orgId, load_id: loadId, side: side.data, kind: p.data.kind, amount_cents: p.data.amount, description: p.data.description,
  });
  if (error) return { error: friendlyError(error) };
  revalidatePath(`/loads/${loadId}`);
  return { ok: true };
}

export async function deleteCharge(loadId: string, chargeId: string) {
  await requireOrg();
  const supabase = await createClient();
  const { error } = await supabase.from("load_charges").delete().eq("id", chargeId).eq("load_id", loadId);
  if (error) throw new Error(friendlyError(error));
  revalidatePath(`/loads/${loadId}`);
}

export async function saveStop(loadId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const org = await requireOrg();
  const p = z.object({
    id: opt, type: z.enum(["pickup", "warehouse", "delivery"]), facility: opt, address: opt, city: z.string().trim().min(1, "City is required"),
    state, zip: opt, window_start: dt, window_end: dt, actual_at: dt,
    reference_number: opt, contact_phone: opt, notes: opt,
    warehouse_service: z.string().trim().transform((v) => (v === "" ? null : v)).refine((v) => v === null || (WAREHOUSE_SERVICES as readonly string[]).includes(v), "Pick a warehouse service").nullable().optional(),
    pallets: z.string().trim().optional().transform((v) => (v ? Number(v) : null)).pipe(z.number().int("Pallets must be a whole number").min(0).max(10000).nullable()),
    storage_days: z.string().trim().optional().transform((v) => (v ? Number(v) : null)).pipe(z.number().int("Storage days must be a whole number").min(0).max(365).nullable()),
    warehouse_cost: dollars.optional(), warehouse_bill: dollars.optional(),
  }).safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues[0].message };
  const supabase = await createClient();
  const { id, warehouse_cost, warehouse_bill, ...fields } = p.data;
  const rest = fields.type === "warehouse" ? fields : { ...fields, warehouse_service: null, storage_days: null };
  // Warehouse costs go on the load as charges (only when the stop is added; edit them later in Money).
  const kind = rest.warehouse_service === "storage" ? "storage" : "transload";
  const label = `Warehouse${rest.facility ? `: ${rest.facility}` : ""}, ${rest.city} ${rest.state}`;
  const whCharges = !id && rest.type === "warehouse" ? [
    warehouse_cost != null && warehouse_cost > 0 && { org_id: org.orgId, load_id: loadId, side: "other", kind, amount_cents: warehouse_cost, description: label },
    warehouse_bill != null && warehouse_bill > 0 && { org_id: org.orgId, load_id: loadId, side: "customer", kind, amount_cents: warehouse_bill, description: label },
  ].filter(Boolean) : [];
  if (id) {
    const { error } = await supabase.from("stops").update(rest).eq("id", id).eq("load_id", loadId);
    if (error) return { error: friendlyError(error) };
  } else {
    const { data: max } = await supabase.from("stops").select("seq").eq("load_id", loadId).order("seq", { ascending: false }).limit(1);
    // A warehouse stop goes before the final delivery by default.
    let seq = (max?.[0]?.seq ?? 0) + 1;
    if (rest.type === "warehouse") {
      const { data: all } = await supabase.from("stops").select("id, seq, type").eq("load_id", loadId).order("seq", { ascending: false });
      const lastDel = (all ?? []).find((s) => s.type === "delivery");
      if (lastDel) {
        // shift stops from the last delivery onward by one, highest first (unique (load_id, seq))
        for (const s of (all ?? []).filter((x) => x.seq >= lastDel.seq)) {
          const { error: me } = await supabase.from("stops").update({ seq: s.seq + 1 }).eq("id", s.id);
          if (me) return { error: friendlyError(me) };
        }
        seq = lastDel.seq;
      }
    }
    const { error } = await supabase.from("stops").insert({ ...rest, org_id: org.orgId, load_id: loadId, seq });
    if (error) return { error: friendlyError(error) };
    if (whCharges.length) {
      const { error: ce } = await supabase.from("load_charges").insert(whCharges);
      if (ce) return { error: `Stop added, but the warehouse cost wasn't: ${friendlyError(ce)}` };
    }
  }
  revalidatePath(`/loads/${loadId}`);
  return { ok: true };
}

export async function deleteStop(loadId: string, stopId: string) {
  await requireOrg();
  const supabase = await createClient();
  await supabase.from("stops").delete().eq("id", stopId).eq("load_id", loadId);
  revalidatePath(`/loads/${loadId}`);
}

const MAX_UPLOAD = 25 * 1024 * 1024;
const ALLOWED = ["application/pdf", "image/jpeg", "image/png", "image/heic", "image/webp"];

export async function uploadDocument(loadId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const org = await requireOrg();
  const type = z.enum(DOC_TYPES).safeParse(form.get("type"));
  const file = form.get("file");
  if (!type.success) return { error: "Choose a document type." };
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a file." };
  if (file.size > MAX_UPLOAD) return { error: "Files must be 25 MB or smaller." };
  if (!ALLOWED.includes(file.type)) return { error: "Upload a PDF or a photo (JPG, PNG, HEIC, WEBP)." };
  const safeName = file.name.replace(/[^\w.\-]+/g, "_").slice(-100);
  const path = `${org.orgId}/${loadId}/${crypto.randomUUID()}-${safeName}`;
  const supabase = await createClient();
  const { error: ue } = await supabase.storage.from("documents").upload(path, file, { contentType: file.type, upsert: false });
  if (ue) return { error: friendlyError(ue) };
  const { error } = await supabase.from("documents").insert({
    org_id: org.orgId, load_id: loadId, type: type.data, file_name: file.name.slice(0, 200), storage_path: path, size_bytes: file.size, mime_type: file.type,
  });
  if (error) {
    await supabase.storage.from("documents").remove([path]);
    return { error: friendlyError(error) };
  }
  revalidatePath(`/loads/${loadId}`);
  return { ok: true, message: "Uploaded." };
}

export async function setDocumentStatus(loadId: string, docId: string, status: "received" | "approved" | "rejected") {
  await requireOrg();
  const supabase = await createClient();
  const { error } = await supabase.from("documents").update({ status }).eq("id", docId).eq("load_id", loadId);
  if (error) throw new Error(friendlyError(error));
  revalidatePath(`/loads/${loadId}`);
}

export async function deleteDocument(loadId: string, docId: string) {
  await requireOrg();
  const supabase = await createClient();
  const { data: doc } = await supabase.from("documents").select("storage_path").eq("id", docId).single();
  const { error } = await supabase.from("documents").delete().eq("id", docId);
  if (error) throw new Error(friendlyError(error));
  if (doc) await supabase.storage.from("documents").remove([doc.storage_path]);
  revalidatePath(`/loads/${loadId}`);
}

export async function duplicateLoad(loadId: string) {
  const org = await requireOrg();
  const supabase = await createClient();
  const { data: src } = await supabase.from("loads").select("customer_id, carrier_id, equipment, commodity, weight_lbs, stops(*), load_charges(*)").eq("id", loadId).single();
  if (!src) throw new Error("Load not found");
  const { data: copy, error } = await supabase.from("loads").insert({
    org_id: org.orgId, customer_id: src.customer_id, carrier_id: src.carrier_id, equipment: src.equipment,
    commodity: src.commodity, weight_lbs: src.weight_lbs, rep_user_id: org.userId, main_dispatcher_id: org.userId, status: "quoted",
  }).select("id").single();
  if (error) throw new Error(friendlyError(error));
  type S = { seq: number; type: string; facility: string | null; address: string | null; city: string; state: string; zip: string | null; contact_phone: string | null; notes: string | null; warehouse_service: string | null; pallets: number | null; storage_days: number | null };
  type C = { side: string; kind: string; amount_cents: number; description: string | null };
  const stops = (src.stops as S[]).map((s) => ({ org_id: org.orgId, load_id: copy.id, seq: s.seq, type: s.type, facility: s.facility, address: s.address, city: s.city, state: s.state, zip: s.zip, contact_phone: s.contact_phone, notes: s.notes, warehouse_service: s.warehouse_service, pallets: s.pallets, storage_days: s.storage_days }));
  const charges = (src.load_charges as C[]).map((c) => ({ org_id: org.orgId, load_id: copy.id, side: c.side, kind: c.kind, amount_cents: c.amount_cents, description: c.description }));
  if (stops.length) await supabase.from("stops").insert(stops);
  if (charges.length) await supabase.from("load_charges").insert(charges);
  redirect(`/loads/${copy.id}`);
}

export async function saveCarrierBill(loadId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const org = await requireOrg();
  const p = z.object({
    carrier_id: z.string().uuid("Assign a carrier first"),
    amount: dollars.pipe(z.number({ message: "Enter the bill amount" }).min(0)),
    received_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), due_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")),
    quick_pay: z.string().optional(), reference: opt,
  }).safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.from("carrier_bills").upsert({
    org_id: org.orgId, load_id: loadId, carrier_id: p.data.carrier_id, amount_cents: p.data.amount, received_on: p.data.received_on,
    due_on: p.data.due_on || null, quick_pay: p.data.quick_pay === "on", reference: p.data.reference,
  }, { onConflict: "load_id" });
  if (error) return { error: friendlyError(error) };
  revalidatePath(`/loads/${loadId}`);
  revalidatePath("/billing");
  return { ok: true, message: "Carrier bill saved." };
}
