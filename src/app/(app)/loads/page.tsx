import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { can, requireOrg } from "@/lib/org";
import { LOAD_SELECT, companiesOfType, financialsFor, lane, missingDocsFor, riskOf, firstPickup, lastDelivery, teamOptions, type LoadRow } from "@/lib/queries";
import { complianceFor, insuranceAlerts } from "@/lib/compliance";
import { EQUIPMENT, LOAD_STATUSES, STATUS_LABEL, STATUS_TONE, DOC_LABEL, formatDate, type DocType } from "@/lib/labels";
import { formatBp, formatCents, marginBp } from "@/lib/money";
import { Badge, Empty, Field, Input, LinkButton, PageHeader, Select, Table, Button, DownloadLink } from "@/components/ui";

export const metadata = { title: "Loads" };

const VIEWS: Record<string, { label: string; statuses?: string[] }> = {
  all: { label: "All" },
  active: { label: "Active", statuses: ["quoted", "booked", "dispatched", "in_transit", "problem"] },
  delivered: { label: "Delivered, not invoiced", statuses: ["delivered"] },
  billed: { label: "Invoiced", statuses: ["invoiced"] },
  closed: { label: "Paid & cancelled", statuses: ["paid", "cancelled"] },
};

const initials = (n: string) => n.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");

type SP = { view?: string; q?: string; status?: string; who?: string; customer?: string; carrier?: string; from?: string; to?: string; pu_from?: string; pu_to?: string; equipment?: string; wh?: string };
const isUuid = (v?: string) => !!v && /^[0-9a-f-]{36}$/i.test(v);
const isDate = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

export default async function LoadsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const org = await requireOrg();
  const sp = await searchParams;
  const view = VIEWS[sp.view ?? "all"] ? (sp.view ?? "all") : "all";
  const supabase = await createClient();
  const who = sp.who === "me" ? org.userId : (isUuid(sp.who) ? sp.who! : null);
  const statuses = sp.status && (LOAD_STATUSES as readonly string[]).includes(sp.status) ? [sp.status] : VIEWS[view].statuses;
  const q = (sp.q ?? "").trim().slice(0, 100);
  const advanced = !!(sp.customer || sp.carrier || sp.from || sp.to || sp.pu_from || sp.pu_to || sp.equipment || sp.wh);
  // One search function in the database (RLS applies) returns matching load ids, newest first.
  // Everything that doesn't depend on the results runs in parallel with the search.
  const [{ data: idRows, error }, team, alerts, customers, carriers] = await Promise.all([supabase.rpc("search_loads", {
    p_q: q || null, p_statuses: statuses ?? null, p_customer: isUuid(sp.customer) ? sp.customer : null, p_carrier: isUuid(sp.carrier) ? sp.carrier : null,
    p_dispatcher: who, p_origin: sp.from?.trim() || null, p_destination: sp.to?.trim() || null,
    p_pickup_from: isDate(sp.pu_from) ? sp.pu_from : null, p_pickup_to: isDate(sp.pu_to) ? sp.pu_to : null,
    p_equipment: sp.equipment || null, p_warehouse: sp.wh === "yes" ? true : sp.wh === "no" ? false : null, p_limit: 300,
  }), teamOptions(org.orgId), insuranceAlerts(), companiesOfType("customer"), companiesOfType("carrier")]);
  const ids = ((idRows ?? []) as unknown as string[]).map((r) => (typeof r === "string" ? r : (r as { search_loads: string }).search_loads));
  const byId = new Map<string, LoadRow>();
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
  const pages = await Promise.all(chunks.map((c) => supabase.from("loads").select(LOAD_SELECT).in("id", c)));
  for (const { data } of pages) for (const l of (data ?? []) as unknown as LoadRow[]) byId.set(l.id, l);
  const loads = ids.map((id) => byId.get(id)).filter(Boolean) as LoadRow[];
  const carrierIds = [...new Set(loads.map((l) => l.carrier_id).filter(Boolean))] as string[];
  const [fin, missing, comp] = await Promise.all([financialsFor(ids), missingDocsFor(ids), complianceFor(carrierIds)]);
  const name = (id: string | null) => (id ? team.find((p) => p.id === id)?.name ?? "Former member" : null);
  const qs = (patch: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    const merged = { ...sp, view, q: q || undefined, ...patch } as Record<string, string | undefined>;
    for (const [k, v] of Object.entries(merged)) if (v) u.set(k, v);
    return `/loads?${u}`;
  };

  return (
    <>
      <PageHeader title="Loads" subtitle="Every order, who is on it, its margin and its paperwork."
        actions={<div className="flex gap-2">
          <DownloadLink href="/export/loads">Export CSV</DownloadLink>
          {can.editLoads(org.role) && <LinkButton href="/loads/new">New load</LinkButton>}
        </div>} />
      {alerts.expired + alerts.soon > 0 && (
        <div className={`mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg px-4 py-3 text-sm ${alerts.expired ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900"}`}>
          <span>⚠ Carrier insurance: {[alerts.expired && `${alerts.expired} carrier${alerts.expired === 1 ? "" : "s"} expired`, alerts.soon && `${alerts.soon} expiring within 30 days`].filter(Boolean).join(", ")}.</span>
          <Link href="/carriers?alerts=1" className="font-medium underline">Review carriers</Link>
        </div>
      )}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1">
          {Object.entries(VIEWS).map(([k, v]) => (
            <Link key={k} href={qs({ view: k, status: undefined })} className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition ${k === view && !sp.status ? "bg-brand-600 text-white shadow-sm" : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"}`}>{v.label}</Link>
          ))}
        </div>
      </div>
      <form className="mb-4 rounded-xl bg-white p-3 shadow-card ring-1 ring-slate-200/80">
        <input type="hidden" name="view" value={view} />
        <div className="flex flex-wrap gap-2">
          <Input name="q" defaultValue={q} placeholder="Search: load #, pickup / delivery #, PO, BOL, customer, carrier, MC, city, truck…" className="min-w-64 flex-1" aria-label="Search loads" />
          <Select name="who" defaultValue={sp.who ?? ""} className="w-44" aria-label="Dispatcher">
            <option value="">Everyone&apos;s loads</option>
            <option value="me">My loads</option>
            {team.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <Select name="status" defaultValue={sp.status ?? ""} className="w-40">
            <option value="">Any status</option>
            {LOAD_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </Select>
          <Button>Search</Button>
          {(q || advanced || sp.who || sp.status) && <LinkButton variant="secondary" href={`/loads?view=${view}`}>Clear</LinkButton>}
        </div>
        <details className="mt-2" open={advanced}>
          <summary className="cursor-pointer text-sm text-brand-700">More filters</summary>
          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Customer"><Select name="customer" defaultValue={sp.customer ?? ""}><option value="">Any customer</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
            <Field label="Carrier"><Select name="carrier" defaultValue={sp.carrier ?? ""}><option value="">Any carrier</option>{carriers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.mc_number ? ` · MC ${c.mc_number}` : ""}</option>)}</Select></Field>
            <Field label="From (pickup)" hint="State, city or ZIP"><Input name="from" defaultValue={sp.from ?? ""} placeholder="TX or Dallas" /></Field>
            <Field label="To (delivery)" hint="State, city or ZIP"><Input name="to" defaultValue={sp.to ?? ""} placeholder="GA or Atlanta" /></Field>
            <Field label="Pickup date from"><Input type="date" name="pu_from" defaultValue={sp.pu_from ?? ""} /></Field>
            <Field label="Pickup date to"><Input type="date" name="pu_to" defaultValue={sp.pu_to ?? ""} /></Field>
            <Field label="Equipment"><Select name="equipment" defaultValue={sp.equipment ?? ""}><option value="">Any</option>{EQUIPMENT.map((e) => <option key={e}>{e}</option>)}</Select></Field>
            <Field label="Warehouse / cross-dock"><Select name="wh" defaultValue={sp.wh ?? ""}><option value="">Any</option><option value="yes">Goes through a warehouse</option><option value="no">Direct (no warehouse)</option></Select></Field>
          </div>
        </details>
      </form>
      {error && <p className="mb-3 text-sm text-red-700">Search failed: {error.message}</p>}
      {(q || advanced) && <p className="mb-2 text-sm text-slate-600">{loads.length === 300 ? "300+" : loads.length} load{loads.length === 1 ? "" : "s"} found.</p>}
      <div className="overflow-hidden rounded-xl bg-white shadow-card ring-1 ring-slate-200/80">
        <Table head={["Load", "Status", "Customer", "Carrier", "Lane", "Pickup", "Delivery", "Main dispatcher", "Team", "Revenue", "Profit", "Margin", "Docs"]}
          empty={loads.length === 0 && <Empty>{q || advanced || who ? "No loads match this search." : "No loads here yet."} {!(q || advanced || who) && can.editLoads(org.role) && <Link className="text-brand-600 underline" href="/loads/new">Create your first load</Link>}</Empty>}>
          {loads.map((l) => {
            const f = fin.get(l.id);
            const miss = (missing.get(l.id) ?? []) as DocType[];
            const risk = riskOf(l);
            const m = f ? marginBp(f.net_profit_cents, f.revenue_cents) : null;
            return (
              <tr key={l.id} className="hover:bg-slate-50">
                <td className="px-3 py-2.5 font-medium"><Link href={`/loads/${l.id}`} className="text-brand-700 hover:underline">#{l.load_number}</Link></td>
                <td className="px-3 py-2.5"><div className="flex flex-wrap gap-1"><Badge tone={STATUS_TONE[l.status]}>{STATUS_LABEL[l.status]}</Badge>{risk && <Badge tone="red">{risk}</Badge>}</div></td>
                <td className="px-3 py-2.5">{l.customer?.name ?? <span className="text-slate-400">—</span>}</td>
                <td className="px-3 py-2.5">{l.carrier?.name ?? <span className="text-slate-400">—</span>}{l.carrier_id && comp.get(l.carrier_id)?.state === "expired" && <span className="ml-1" title={comp.get(l.carrier_id)!.issues.join("\n")}><Badge tone="red">Insurance</Badge></span>}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">{lane(l)}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">{formatDate(firstPickup(l)?.window_start)}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">{formatDate(lastDelivery(l)?.window_start)}</td>
                <td className="whitespace-nowrap px-3 py-2.5">{name(l.main_dispatcher_id) ?? <span className="text-slate-400">—</span>}</td>
                <td className="px-3 py-2.5">
                  <div className="flex gap-0.5" title={(l.dispatchers ?? []).map((d) => name(d.user_id)).join(", ")}>
                    {(l.dispatchers ?? []).map((d) => {
                      const n = name(d.user_id) ?? "?";
                      return <span key={d.user_id} className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-semibold ${d.user_id === l.main_dispatcher_id ? "bg-brand-600 text-white" : "bg-slate-200 text-slate-700"}`}>{initials(n)}</span>;
                    })}
                  </div>
                </td>
                <td className="num px-3 py-2.5 text-right">{f ? formatCents(f.revenue_cents) : "—"}</td>
                <td className={`num px-3 py-2.5 text-right ${f && f.net_profit_cents < 0 ? "text-red-700" : ""}`}>{f ? formatCents(f.net_profit_cents) : "—"}</td>
                <td className={`num px-3 py-2.5 text-right ${m !== null && m < 0 ? "text-red-700" : ""}`}>{formatBp(m)}</td>
                <td className="px-3 py-2.5">{miss.length === 0 ? <Badge tone="green">Complete</Badge> : <span title={miss.map((d) => DOC_LABEL[d]).join(", ")}><Badge tone="amber">Missing {miss.map((d) => DOC_LABEL[d]).join(", ")}</Badge></span>}</td>
              </tr>
            );
          })}
        </Table>
      </div>
      {loads.length === 300 && <p className="mt-2 text-xs text-slate-500">Showing the latest 300 loads. Use filters to narrow down.</p>}
    </>
  );
}
