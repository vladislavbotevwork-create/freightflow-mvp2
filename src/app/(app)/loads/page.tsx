import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { can, requireOrg } from "@/lib/org";
import { LOAD_SELECT, financialsFor, lane, missingDocsFor, riskOf, firstPickup, lastDelivery, type LoadRow } from "@/lib/queries";
import { LOAD_STATUSES, STATUS_LABEL, STATUS_TONE, DOC_LABEL, formatDate, type DocType } from "@/lib/labels";
import { formatBp, formatCents, marginBp } from "@/lib/money";
import { Badge, Empty, Input, LinkButton, PageHeader, Select, Table, Button, DownloadLink } from "@/components/ui";

export const metadata = { title: "Loads" };

const VIEWS: Record<string, { label: string; statuses?: string[] }> = {
  active: { label: "Active", statuses: ["quoted", "booked", "dispatched", "in_transit", "problem"] },
  delivered: { label: "Delivered, not invoiced", statuses: ["delivered"] },
  billed: { label: "Invoiced", statuses: ["invoiced"] },
  closed: { label: "Paid & cancelled", statuses: ["paid", "cancelled"] },
  all: { label: "All" },
};

export default async function LoadsPage({ searchParams }: { searchParams: Promise<{ view?: string; q?: string; status?: string }> }) {
  const org = await requireOrg();
  const sp = await searchParams;
  const view = VIEWS[sp.view ?? "active"] ? (sp.view ?? "active") : "active";
  const supabase = await createClient();
  let query = supabase.from("loads").select(LOAD_SELECT).order("load_number", { ascending: false }).limit(300);
  const statuses = sp.status ? [sp.status] : VIEWS[view].statuses;
  if (statuses) query = query.in("status", statuses);
  const q = (sp.q ?? "").trim();
  if (q) {
    const n = Number(q.replace(/^#/, ""));
    query = Number.isInteger(n) && n > 0
      ? query.eq("load_number", n)
      : query.or(`customer_ref.ilike.%${q.replace(/[%,()]/g, "")}%,po_number.ilike.%${q.replace(/[%,()]/g, "")}%,bol_number.ilike.%${q.replace(/[%,()]/g, "")}%,pro_number.ilike.%${q.replace(/[%,()]/g, "")}%`);
  }
  const { data, error } = await query;
  const loads = (data ?? []) as unknown as LoadRow[];
  const ids = loads.map((l) => l.id);
  const [fin, missing] = await Promise.all([financialsFor(ids), missingDocsFor(ids)]);

  return (
    <>
      <PageHeader title="Loads" subtitle="Every shipment, its margin and its paperwork."
        actions={<div className="flex gap-2">
          <DownloadLink href="/export/loads">Export CSV</DownloadLink>
          {can.editLoads(org.role) && <LinkButton href="/loads/new">New load</LinkButton>}
        </div>} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1">
          {Object.entries(VIEWS).map(([k, v]) => (
            <Link key={k} href={`/loads?view=${k}`} className={`rounded-md px-3 py-1.5 text-sm ${k === view && !sp.status ? "bg-slate-900 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"}`}>{v.label}</Link>
          ))}
        </div>
        <form className="flex gap-2">
          <input type="hidden" name="view" value={view} />
          <Select name="status" defaultValue={sp.status ?? ""} className="w-40">
            <option value="">Any status</option>
            {LOAD_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </Select>
          <Input name="q" defaultValue={q} placeholder="Load #, PO, BOL, PRO, ref" className="w-56" />
          <Button variant="secondary">Filter</Button>
        </form>
      </div>
      {error && <p className="mb-3 text-sm text-red-700">{error.message}</p>}
      <div className="rounded-lg bg-white ring-1 ring-slate-200">
        <Table head={["Load", "Status", "Customer", "Lane", "Pickup", "Delivery", "Revenue", "Profit", "Margin", "Docs"]}
          empty={loads.length === 0 && <Empty>No loads here yet. {can.editLoads(org.role) && <Link className="text-brand-600 underline" href="/loads/new">Create your first load</Link>}</Empty>}>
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
                <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">{lane(l)}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">{formatDate(firstPickup(l)?.window_start)}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">{formatDate(lastDelivery(l)?.window_start)}</td>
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
