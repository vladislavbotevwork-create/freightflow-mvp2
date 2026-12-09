import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { LoadStatus } from "@/lib/labels";

export interface StopRow {
  id: string; seq: number; type: "pickup" | "delivery" | "warehouse"; facility: string | null; address: string | null; city: string; state: string; zip: string | null;
  window_start: string | null; window_end: string | null; actual_at: string | null;
  reference_number: string | null; contact_phone: string | null; notes: string | null; warehouse_service: string | null; pallets: number | null; storage_days: number | null;
}
export interface LoadRow {
  id: string; load_number: number; status: LoadStatus; customer_id: string | null; carrier_id: string | null; rep_user_id: string | null;
  equipment: string | null; commodity: string | null; weight_lbs: number | null; customer_ref: string | null; po_number: string | null;
  bol_number: string | null; pro_number: string | null; notes: string | null; created_at: string;
  main_dispatcher_id: string | null; carrier_booked_by_id: string | null; truck_id: string | null;
  dispatchers: { user_id: string }[];
  customer: { id: string; name: string } | null; carrier: { id: string; name: string; mc_number: string | null } | null;
  stops: StopRow[];
}
export interface FinRow { load_id: string; revenue_cents: number; carrier_cost_cents: number; other_cost_cents: number; gross_profit_cents: number; net_profit_cents: number }

export const LOAD_SELECT = "id, load_number, status, customer_id, carrier_id, rep_user_id, equipment, commodity, weight_lbs, customer_ref, po_number, bol_number, pro_number, notes, created_at, main_dispatcher_id, carrier_booked_by_id, truck_id, dispatchers:load_dispatchers(user_id), customer:companies!loads_customer_id_org_id_fkey(id,name), carrier:companies!loads_carrier_id_org_id_fkey(id,name,mc_number), stops(id,seq,type,facility,address,city,state,zip,window_start,window_end,actual_at,reference_number,contact_phone,notes,warehouse_service,pallets,storage_days)";

export async function financialsFor(ids: string[]): Promise<Map<string, FinRow>> {
  const map = new Map<string, FinRow>();
  if (ids.length === 0) return map;
  const supabase = await createClient();
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 150) chunks.push(ids.slice(i, i + 150));
  const res = await Promise.all(chunks.map((c) => supabase.from("load_financials").select("*").in("load_id", c)));
  for (const { data } of res) {
    for (const r of data ?? []) map.set(r.load_id, {
      load_id: r.load_id, revenue_cents: Number(r.revenue_cents), carrier_cost_cents: Number(r.carrier_cost_cents),
      other_cost_cents: Number(r.other_cost_cents), gross_profit_cents: Number(r.gross_profit_cents), net_profit_cents: Number(r.net_profit_cents),
    });
  }
  return map;
}

export async function missingDocsFor(ids: string[]): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  if (ids.length === 0) return map;
  const supabase = await createClient();
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 150) chunks.push(ids.slice(i, i + 150));
  const res = await Promise.all(chunks.map((c) => supabase.from("load_doc_status").select("load_id, missing_docs").in("load_id", c)));
  for (const { data } of res) {
    for (const r of data ?? []) map.set(r.load_id, r.missing_docs ?? []);
  }
  return map;
}

export function sortedStops(l: Pick<LoadRow, "stops">): StopRow[] {
  return [...(l.stops ?? [])].sort((a, b) => a.seq - b.seq);
}
export function firstPickup(l: Pick<LoadRow, "stops">) { return sortedStops(l).find((s) => s.type === "pickup"); }
export function lastDelivery(l: Pick<LoadRow, "stops">) { return [...sortedStops(l)].reverse().find((s) => s.type === "delivery"); }
export function lane(l: Pick<LoadRow, "stops">): string {
  const p = firstPickup(l), d = lastDelivery(l);
  return `${p ? `${p.city}, ${p.state}` : "?"} → ${d ? `${d.city}, ${d.state}` : "?"}`;
}

/** Late = an appointment passed and the load hasn't moved past that stage. */
export function riskOf(l: Pick<LoadRow, "status" | "stops">, now = Date.now()): string | null {
  const p = firstPickup(l), d = lastDelivery(l);
  const pickupBy = p?.window_end ?? p?.window_start;
  const deliverBy = d?.window_end ?? d?.window_start;
  if (["quoted", "booked", "dispatched"].includes(l.status) && pickupBy && Date.parse(pickupBy) < now && !p?.actual_at) return "Pickup overdue";
  if (["booked", "dispatched", "in_transit"].includes(l.status) && deliverBy && Date.parse(deliverBy) < now) return "Delivery overdue";
  return null;
}

export async function companiesOfType(type: "customer" | "carrier") {
  const supabase = await createClient();
  const { data } = await supabase.from("companies").select("id, name, mc_number").in("type", [type, "both"]).order("name");
  return data ?? [];
}

export async function teamMembers(orgId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("memberships").select("user_id, role").eq("org_id", orgId);
  const ids = (data ?? []).map((m) => m.user_id);
  const { data: profiles } = ids.length ? await supabase.from("profiles").select("user_id, full_name, email").in("user_id", ids) : { data: [] };
  return (data ?? []).map((m) => ({ ...m, profile: profiles?.find((p) => p.user_id === m.user_id) }));
}

export type Person = { id: string; name: string; role: string };

/** Team members as pick-list options, sorted by name. */
export async function teamOptions(orgId: string): Promise<Person[]> {
  const members = await teamMembers(orgId);
  return members
    .map((m) => ({ id: m.user_id as string, role: m.role as string, name: (m.profile?.full_name || m.profile?.email || "Team member") as string }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
