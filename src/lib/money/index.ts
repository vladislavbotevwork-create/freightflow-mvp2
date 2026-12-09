/**
 * Money engine. All amounts are integer cents. No floating point arithmetic on money.
 * The margin formula MUST stay identical to the SQL view public.load_financials.
 */

export type ChargeSide = "customer" | "carrier" | "other";
export type ChargeKind =
  | "linehaul" | "fuel" | "detention" | "lumper" | "layover" | "tonu" | "accessorial"
  | "expense" | "admin" | "adjustment" | "transload" | "storage";

export interface Charge {
  side: ChargeSide;
  kind: ChargeKind;
  amount_cents: number;
}

export interface LoadFinancials {
  revenueCents: number;
  carrierCostCents: number;
  otherCostCents: number;
  grossProfitCents: number;
  netProfitCents: number;
  /** gross margin in basis points (1% = 100 bp); null when revenue is 0 */
  grossMarginBp: number | null;
  /** net margin in basis points; null when revenue is 0 */
  netMarginBp: number | null;
}

function assertCents(n: number, label = "amount"): void {
  if (!Number.isSafeInteger(n)) throw new Error(`${label} must be an integer number of cents`);
}

/** Divide and round half away from zero, integers only. */
export function divRound(numerator: number, denominator: number): number {
  assertCents(numerator, "numerator");
  assertCents(denominator, "denominator");
  if (denominator === 0) throw new Error("division by zero");
  const sign = Math.sign(numerator) * Math.sign(denominator);
  const n = Math.abs(numerator);
  const d = Math.abs(denominator);
  const q = Math.floor(n / d);
  const r = n - q * d;
  return sign * (r * 2 >= d ? q + 1 : q);
}

export function marginBp(profitCents: number, revenueCents: number): number | null {
  if (revenueCents === 0) return null;
  return divRound(profitCents * 10000, revenueCents);
}

export function computeLoadFinancials(charges: readonly Charge[]): LoadFinancials {
  let revenue = 0, carrier = 0, other = 0;
  for (const c of charges) {
    assertCents(c.amount_cents);
    if (c.side === "customer") revenue += c.amount_cents;
    else if (c.side === "carrier") carrier += c.amount_cents;
    else other += c.amount_cents;
  }
  const gross = revenue - carrier;
  const net = gross - other;
  return {
    revenueCents: revenue,
    carrierCostCents: carrier,
    otherCostCents: other,
    grossProfitCents: gross,
    netProfitCents: net,
    grossMarginBp: marginBp(gross, revenue),
    netMarginBp: marginBp(net, revenue),
  };
}

/** Sum financials across many loads (for reports). */
export function sumFinancials(list: readonly Pick<LoadFinancials, "revenueCents" | "carrierCostCents" | "otherCostCents">[]): LoadFinancials {
  const charges: Charge[] = [];
  for (const f of list) {
    charges.push({ side: "customer", kind: "linehaul", amount_cents: f.revenueCents });
    charges.push({ side: "carrier", kind: "linehaul", amount_cents: f.carrierCostCents });
    charges.push({ side: "other", kind: "expense", amount_cents: f.otherCostCents });
  }
  return computeLoadFinancials(charges);
}

/** Parse a user-typed dollar string ("3,600.50", "$3600", "-12.5") into cents. Rejects >2 decimals. */
export function parseDollars(input: string): number {
  const s = input.trim().replace(/[$,\s]/g, "");
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) throw new Error(`Invalid amount: "${input}"`);
  const neg = s.startsWith("-");
  const [whole, frac = ""] = s.replace("-", "").split(".");
  const cents = Number(whole) * 100 + Number((frac + "00").slice(0, 2));
  if (!Number.isSafeInteger(cents)) throw new Error("Amount too large");
  return neg ? -cents : cents;
}

export function formatCents(cents: number, opts: { sign?: boolean } = {}): string {
  assertCents(cents);
  const neg = cents < 0;
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100).toLocaleString("en-US");
  const c = String(abs % 100).padStart(2, "0");
  const prefix = neg ? "-" : opts.sign && cents > 0 ? "+" : "";
  return `${prefix}$${dollars}.${c}`;
}

export function formatBp(bp: number | null): string {
  if (bp === null) return "—";
  const neg = bp < 0;
  const abs = Math.abs(bp);
  return `${neg ? "-" : ""}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}%`;
}

// ---------------------------------------------------------------------------
// Accounts receivable aging
// ---------------------------------------------------------------------------
export type AgingBucket = "current" | "1-30" | "31-60" | "61-90" | "90+";
export const AGING_BUCKETS: AgingBucket[] = ["current", "1-30", "31-60", "61-90", "90+"];

/** Days between two ISO dates (YYYY-MM-DD), computed in UTC to avoid DST drift. */
export function daysBetween(fromIso: string, toIso: string): number {
  const a = Date.parse(fromIso + "T00:00:00Z");
  const b = Date.parse(toIso + "T00:00:00Z");
  if (Number.isNaN(a) || Number.isNaN(b)) throw new Error("invalid date");
  return Math.round((b - a) / 86_400_000);
}

export function agingBucket(dueOnIso: string, asOfIso: string): AgingBucket {
  const late = daysBetween(dueOnIso, asOfIso);
  if (late <= 0) return "current";
  if (late <= 30) return "1-30";
  if (late <= 60) return "31-60";
  if (late <= 90) return "61-90";
  return "90+";
}

export interface OpenInvoice { customerId: string; dueOn: string; balanceCents: number }

export function agingReport(invoices: readonly OpenInvoice[], asOfIso: string) {
  const byCustomer = new Map<string, Record<AgingBucket, number> & { total: number }>();
  const totals: Record<AgingBucket, number> & { total: number } = { current: 0, "1-30": 0, "31-60": 0, "61-90": 0, "90+": 0, total: 0 };
  for (const inv of invoices) {
    assertCents(inv.balanceCents);
    if (inv.balanceCents <= 0) continue;
    const b = agingBucket(inv.dueOn, asOfIso);
    const row = byCustomer.get(inv.customerId) ?? { current: 0, "1-30": 0, "31-60": 0, "61-90": 0, "90+": 0, total: 0 };
    row[b] += inv.balanceCents; row.total += inv.balanceCents;
    totals[b] += inv.balanceCents; totals.total += inv.balanceCents;
    byCustomer.set(inv.customerId, row);
  }
  return { byCustomer, totals };
}

export function addDaysIso(iso: string, days: number): string {
  const t = Date.parse(iso + "T00:00:00Z") + days * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}
