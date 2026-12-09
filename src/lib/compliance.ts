import "server-only";
import { createClient } from "@/lib/supabase/server";
import { complianceStatus, type PolicyLite, type TruckLite } from "@/lib/compliance-status";
import type { ExpiryState } from "@/lib/labels";

export type ComplianceSummary = { state: ExpiryState; issues: string[]; trucks: number; duplicateTrucks: number };

/** Compliance roll-up for many carriers at once (lists, load pages). */
export async function complianceFor(carrierIds: string[]): Promise<Map<string, ComplianceSummary>> {
  const out = new Map<string, ComplianceSummary>();
  if (!carrierIds.length) return out;
  const supabase = await createClient();
  const pol: (PolicyLite & { company_id: string })[] = [];
  const trk: (TruckLite & { id: string; carrier_id: string })[] = [];
  for (let i = 0; i < carrierIds.length; i += 200) {
    const chunk = carrierIds.slice(i, i + 200);
    const [{ data: p }, { data: t }] = await Promise.all([
      supabase.from("carrier_insurance").select("company_id, coverage, expires_on").in("company_id", chunk),
      supabase.from("trucks").select("id, carrier_id, unit_number, plate, vin, insurance_expires_on, active").in("carrier_id", chunk),
    ]);
    pol.push(...(p ?? [])); trk.push(...(t ?? []));
  }
  const truckIds = trk.map((t) => t.id);
  const dupes = new Set<string>();
  for (let i = 0; i < truckIds.length; i += 200) {
    const { data } = await supabase.from("truck_duplicates").select("truck_id").in("truck_id", truckIds.slice(i, i + 200));
    for (const d of data ?? []) dupes.add(d.truck_id);
  }
  for (const id of carrierIds) {
    const ts = trk.filter((t) => t.carrier_id === id);
    const s = complianceStatus(pol.filter((p) => p.company_id === id), ts);
    out.set(id, { ...s, trucks: ts.filter((t) => t.active).length, duplicateTrucks: ts.filter((t) => dupes.has(t.id)).length });
  }
  return out;
}

/** Count of carriers with expired / soon-to-expire insurance in the org (home page banner). */
export async function insuranceAlerts(): Promise<{ expired: number; soon: number; ids: string[] }> {
  const supabase = await createClient();
  const { data } = await supabase.from("companies").select("id").in("type", ["carrier", "both"]).limit(2000);
  const ids = (data ?? []).map((c) => c.id);
  const [pols, trucks] = await Promise.all([
    supabase.from("carrier_insurance").select("company_id").limit(1),
    supabase.from("trucks").select("id").limit(1),
  ]);
  if (!pols.data?.length && !trucks.data?.length) return { expired: 0, soon: 0, ids: [] };
  const m = await complianceFor(ids);
  let expired = 0, soon = 0; const flagged: string[] = [];
  for (const [id, s] of m) {
    if (s.state === "expired") { expired++; flagged.push(id); }
    if (s.state === "soon") { soon++; flagged.push(id); }
  }
  return { expired, soon, ids: flagged };
}
