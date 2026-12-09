/** Carrier compliance roll-up. Pure: shared by pages and tests. */
import { COVERAGE_LABEL, expiryState, formatDate, type ExpiryState } from "@/lib/labels";

export type PolicyLite = { coverage: string; expires_on: string };
export type TruckLite = { unit_number: string | null; plate: string | null; vin: string | null; insurance_expires_on: string | null; active: boolean };

const RANK: Record<ExpiryState, number> = { ok: 0, none: 1, soon: 2, expired: 3 };

/**
 * For each coverage the newest policy counts (a renewal replaces the old one).
 * Worst of: current policies, active trucks with an expiry date. No policies at all = "none".
 */
export function complianceStatus(policies: PolicyLite[], trucks: TruckLite[], now = Date.now()): { state: ExpiryState; issues: string[] } {
  const latest = new Map<string, string>();
  for (const p of policies) if (!latest.has(p.coverage) || p.expires_on > latest.get(p.coverage)!) latest.set(p.coverage, p.expires_on);
  let state: ExpiryState = latest.size ? "ok" : "none";
  const issues: string[] = latest.size ? [] : ["No insurance on file"];
  const bump = (s: ExpiryState) => { if (RANK[s] > RANK[state]) state = s; };
  for (const [cov, d] of latest) {
    const e = expiryState(d, now);
    if (e.state === "expired") issues.push(`${COVERAGE_LABEL[cov] ?? cov} insurance expired ${formatDate(d)}`);
    if (e.state === "soon") issues.push(`${COVERAGE_LABEL[cov] ?? cov} insurance expires ${formatDate(d)}`);
    bump(e.state);
  }
  for (const t of trucks) {
    if (!t.active || !t.insurance_expires_on) continue;
    const e = expiryState(t.insurance_expires_on, now);
    const name = t.unit_number ? `Unit ${t.unit_number}` : t.plate ? `Plate ${t.plate}` : "A truck";
    if (e.state === "expired") issues.push(`${name}: insurance expired ${formatDate(t.insurance_expires_on)}`);
    if (e.state === "soon") issues.push(`${name}: insurance expires ${formatDate(t.insurance_expires_on)}`);
    if (e.state === "expired" || e.state === "soon") bump(e.state);
  }
  return { state, issues };
}
