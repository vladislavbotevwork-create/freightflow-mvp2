import "server-only";
import { createClient } from "@/lib/supabase/server";
import { EXPIRY_WARN_DAYS, expiryState, formatDate, type ExpiryState } from "@/lib/labels";

export type ComplianceSummary = { state: ExpiryState; issues: string[]; trucks: number; duplicateTrucks: number };
type Row = { company_id: string; policy_expires_on: string | null; coverages: number; truck_expires_on: string | null; active_trucks: number; duplicate_trucks: number };

const RANK: Record<ExpiryState, number> = { ok: 0, none: 1, soon: 2, expired: 3 };

/** Same rules as complianceStatus(), from the carrier_compliance view's earliest dates. */
export function summarize(r: Row, now = Date.now()): ComplianceSummary {
  let state: ExpiryState = r.coverages > 0 ? "ok" : "none";
  const issues: string[] = r.coverages > 0 ? [] : ["No insurance on file"];
  const p = expiryState(r.policy_expires_on, now);
  if (r.coverages > 0 && (p.state === "expired" || p.state === "soon")) {
    state = p.state;
    issues.push(`Insurance ${p.state === "expired" ? "expired" : "expires"} ${formatDate(r.policy_expires_on)}`);
  }
  const t = expiryState(r.truck_expires_on, now);
  if (t.state === "expired" || t.state === "soon") {
    if (RANK[t.state] > RANK[state]) state = t.state;
    issues.push(`A truck's insurance ${t.state === "expired" ? "expired" : "expires"} ${formatDate(r.truck_expires_on)}`);
  }
  return { state, issues, trucks: r.active_trucks, duplicateTrucks: r.duplicate_trucks };
}

const COLS = "company_id, policy_expires_on, coverages, truck_expires_on, active_trucks, duplicate_trucks";

/** Compliance roll-up for many carriers at once (lists, load pages). */
export async function complianceFor(carrierIds: string[]): Promise<Map<string, ComplianceSummary>> {
  const out = new Map<string, ComplianceSummary>();
  if (!carrierIds.length) return out;
  const supabase = await createClient();
  for (let i = 0; i < carrierIds.length; i += 150) {
    const { data } = await supabase.from("carrier_compliance").select(COLS).in("company_id", carrierIds.slice(i, i + 150));
    for (const r of (data ?? []) as Row[]) out.set(r.company_id, summarize(r));
  }
  return out;
}

/** Carriers with expired / soon-to-expire insurance (home page banner). One small query. */
export async function insuranceAlerts(): Promise<{ expired: number; soon: number }> {
  const supabase = await createClient();
  const cutoff = new Date(Date.now() + EXPIRY_WARN_DAYS * 86_400_000).toISOString().slice(0, 10);
  const { data } = await supabase.from("carrier_compliance").select(COLS)
    .or(`policy_expires_on.lte.${cutoff},truck_expires_on.lte.${cutoff}`).limit(2000);
  let expired = 0, soon = 0;
  for (const r of (data ?? []) as Row[]) {
    const s = summarize(r).state;
    if (s === "expired") expired++;
    if (s === "soon") soon++;
  }
  return { expired, soon };
}
