import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireOrg } from "@/lib/org";
import { toCsv } from "@/lib/import/csv";
import { teamOptions } from "@/lib/queries";
import { CATEGORY_LABEL, LEAD_SOURCE_LABEL, RELATIONSHIP_LABEL } from "@/lib/labels";

type Client = Awaited<ReturnType<typeof createClient>>;
const PAGE = 1000;
const MAX_ROWS = 50000;
const money = (c: number | null | undefined) => (c == null ? "" : (c / 100).toFixed(2));

/** Reads every row of a query, a page at a time (PostgREST caps a single response). */
async function all<T>(fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await fetchPage(from, from + PAGE - 1);
    if (error) throw new Error("export query failed");
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

async function inChunks<T>(ids: string[], q: (chunk: string[]) => PromiseLike<{ data: T[] | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += 200) out.push(...((await q(ids.slice(i, i + 200))).data ?? []));
  return out;
}

const COMPANY_HEADERS = ["Company name", "MC number", "DOT number", "Street address", "City", "State", "Company phone", "Company email", "Payment terms (days)", "Notes", "Contact name", "Contact email", "Contact phone", "ZIP", "Website", "Customer type", "Status", "Came from", "How / why"];

async function companies(supabase: Client, orgId: string, type: "customer" | "carrier") {
  type Row = { id: string; name: string; mc_number: string | null; dot_number: string | null; address: string | null; city: string | null; state: string | null; phone: string | null; email: string | null; payment_terms_days: number | null; notes: string | null; zip: string | null; website: string | null; category: string | null; relationship_status: string | null; lead_source: string | null; lead_source_detail: string | null };
  const list = await all<Row>((a, b) => supabase.from("companies")
    .select("id, name, mc_number, dot_number, address, city, state, phone, email, payment_terms_days, notes, zip, website, category, relationship_status, lead_source, lead_source_detail")
    .eq("org_id", orgId).in("type", [type, "both"]).order("name").range(a, b));
  const contacts = await inChunks<{ company_id: string; name: string; email: string | null; phone: string | null }>(list.map((c) => c.id),
    (ids) => supabase.from("contacts").select("company_id, name, email, phone").in("company_id", ids).order("created_at"));
  const first = new Map<string, (typeof contacts)[number]>();
  for (const c of contacts) if (!first.has(c.company_id)) first.set(c.company_id, c);
  return toCsv(COMPANY_HEADERS, list.map((c) => {
    const k = first.get(c.id);
    return [c.name, c.mc_number, c.dot_number, c.address, c.city, c.state, c.phone, c.email, c.payment_terms_days, c.notes, k?.name, k?.email, k?.phone,
      c.zip, c.website, c.category ? CATEGORY_LABEL[c.category] : "", type === "customer" ? RELATIONSHIP_LABEL[c.relationship_status ?? ""] ?? "" : "", c.lead_source ? LEAD_SOURCE_LABEL[c.lead_source] : "", c.lead_source_detail];
  }));
}

async function loads(supabase: Client, orgId: string) {
  type Row = { id: string; load_number: number; status: string; created_at: string; equipment: string | null; commodity: string | null; weight_lbs: number | null; customer_ref: string | null; po_number: string | null; bol_number: string | null; pro_number: string | null; main_dispatcher_id: string | null; rep_user_id: string | null; carrier_booked_by_id: string | null; customer: { name: string } | null; carrier: { name: string; mc_number: string | null } | null; truck: { unit_number: string | null; plate: string | null } | null; dispatchers: { user_id: string }[] };
  const list = await all<Row>((a, b) => supabase.from("loads")
    .select("id, load_number, status, created_at, equipment, commodity, weight_lbs, customer_ref, po_number, bol_number, pro_number, main_dispatcher_id, rep_user_id, carrier_booked_by_id, truck:trucks!loads_truck_fk(unit_number, plate), dispatchers:load_dispatchers(user_id), customer:companies!loads_customer_id_org_id_fkey(name), carrier:companies!loads_carrier_id_org_id_fkey(name, mc_number)")
    .eq("org_id", orgId).order("load_number", { ascending: false }).range(a, b) as unknown as PromiseLike<{ data: Row[] | null; error: unknown }>);
  const ids = list.map((l) => l.id);
  const stops = await inChunks<{ load_id: string; seq: number; type: string; city: string; state: string; window_start: string | null; reference_number: string | null; facility: string | null }>(ids,
    (c) => supabase.from("stops").select("load_id, seq, type, city, state, window_start, reference_number, facility").in("load_id", c).order("seq"));
  const fin = await inChunks<{ load_id: string; revenue_cents: number; carrier_cost_cents: number; other_cost_cents: number; net_profit_cents: number }>(ids,
    (c) => supabase.from("load_financials").select("load_id, revenue_cents, carrier_cost_cents, other_cost_cents, net_profit_cents").in("load_id", c));
  const finBy = new Map(fin.map((f) => [f.load_id, f]));
  const stopsBy = new Map<string, typeof stops>();
  for (const s of stops) stopsBy.set(s.load_id, [...(stopsBy.get(s.load_id) ?? []), s]);
  const day = (t: string | null | undefined) => (t ? t.slice(0, 10) : "");
  const team = await teamOptions(orgId);
  const who = (id: string | null | undefined) => (id ? team.find((p) => p.id === id)?.name ?? "" : "");
  return toCsv(
    ["Load #", "Status", "Created", "Customer", "Carrier", "Carrier MC", "Origin", "Pickup date", "Destination", "Delivery date", "Stops", "Equipment", "Commodity", "Weight (lbs)", "Customer ref", "PO #", "BOL #", "PRO #", "Revenue (USD)", "Carrier cost (USD)", "Other costs (USD)", "Net profit (USD)", "Margin %", "Main dispatcher", "Responsible dispatchers", "Sold by", "Truck booked by", "Truck", "Pickup #", "Delivery #", "Warehouse"],
    list.map((l) => {
      const s = stopsBy.get(l.id) ?? [];
      const pu = s.find((x) => x.type === "pickup");
      const del = [...s].reverse().find((x) => x.type === "delivery");
      const f = finBy.get(l.id);
      const margin = f && f.revenue_cents > 0 ? ((f.net_profit_cents / f.revenue_cents) * 100).toFixed(1) : "";
      return [l.load_number, l.status, day(l.created_at), l.customer?.name, l.carrier?.name, l.carrier?.mc_number,
        pu ? `${pu.city}, ${pu.state}` : "", day(pu?.window_start), del ? `${del.city}, ${del.state}` : "", day(del?.window_start), s.length,
        l.equipment, l.commodity, l.weight_lbs, l.customer_ref, l.po_number, l.bol_number, l.pro_number,
        money(f?.revenue_cents), money(f?.carrier_cost_cents), money(f?.other_cost_cents), money(f?.net_profit_cents), margin,
        who(l.main_dispatcher_id), (l.dispatchers ?? []).map((d) => who(d.user_id)).filter(Boolean).join("; "), who(l.rep_user_id), who(l.carrier_booked_by_id),
        l.truck ? (l.truck.unit_number ?? l.truck.plate ?? "") : "", pu?.reference_number, del?.reference_number,
        s.filter((x) => x.type === "warehouse").map((x) => [x.facility, `${x.city}, ${x.state}`].filter(Boolean).join(" ")).join("; ")];
    }));
}

async function invoices(supabase: Client, orgId: string) {
  type Row = { invoice_id: string; number: string; load_id: string; customer_id: string; issued_on: string; due_on: string; total_cents: number; paid_cents: number; balance_cents: number; days_past_due: number; status: string; sent_at: string | null };
  const list = await all<Row>((a, b) => supabase.from("invoice_balances")
    .select("invoice_id, number, load_id, customer_id, issued_on, due_on, total_cents, paid_cents, balance_cents, days_past_due, status, sent_at")
    .eq("org_id", orgId).order("issued_on", { ascending: false }).range(a, b));
  const custs = await inChunks<{ id: string; name: string }>([...new Set(list.map((i) => i.customer_id))],
    (c) => supabase.from("companies").select("id, name").in("id", c));
  const lds = await inChunks<{ id: string; load_number: number }>([...new Set(list.map((i) => i.load_id))],
    (c) => supabase.from("loads").select("id, load_number").in("id", c));
  const cn = new Map(custs.map((c) => [c.id, c.name]));
  const ln = new Map(lds.map((l) => [l.id, l.load_number]));
  return toCsv(
    ["Invoice #", "Customer", "Load #", "Issued", "Due", "Sent", "Total (USD)", "Paid (USD)", "Balance (USD)", "Days past due", "Status"],
    list.map((i) => [i.number, cn.get(i.customer_id), ln.get(i.load_id), i.issued_on, i.due_on, i.sent_at?.slice(0, 10) ?? "",
      money(i.total_cents), money(i.paid_cents), money(i.balance_cents), i.status === "open" || i.status === "partial" ? i.days_past_due : "", i.status]));
}

const TEMPLATE_ROWS: Record<string, unknown[][]> = {
  "template-customer": [["Acme Foods LLC", "", "", "100 Main St", "Dallas", "TX", "214-555-0100", "ap@acmefoods.example", 30, "", "Jane Smith", "jane@acmefoods.example", "214-555-0101"]],
  "template-carrier": [["Fast Lane Trucking Inc", "123456", "2345678", "", "Joliet", "IL", "815-555-0100", "dispatch@fastlane.example", 30, "", "Mike Lee", "mike@fastlane.example", "815-555-0102"]],
};

export async function GET(_: Request, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  const org = await requireOrg();
  const supabase = await createClient();
  const date = new Date().toISOString().slice(0, 10);
  let csv: string;
  try {
    switch (kind) {
      case "customers": csv = await companies(supabase, org.orgId, "customer"); break;
      case "carriers": csv = await companies(supabase, org.orgId, "carrier"); break;
      case "loads": csv = await loads(supabase, org.orgId); break;
      case "invoices": csv = await invoices(supabase, org.orgId); break;
      case "template-customer": case "template-carrier": csv = toCsv(COMPANY_HEADERS.slice(0, 13), TEMPLATE_ROWS[kind]); break;
      default: return new NextResponse("Not found", { status: 404 });
    }
  } catch {
    return new NextResponse("Export failed. Please try again.", { status: 500 });
  }
  const name = kind.startsWith("template") ? `${kind.replace("template-", "")}s-import-template.csv` : `${kind}-${date}.csv`;
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
