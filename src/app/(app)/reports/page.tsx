import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireOrg } from "@/lib/org";
import { financialsFor, firstPickup, lastDelivery, type FinRow } from "@/lib/queries";
import { addDaysIso, formatBp, formatCents, marginBp } from "@/lib/money";
import { Card, Empty, PageHeader, Stat, Table } from "@/components/ui";

export const metadata = { title: "Reports" };

const PERIODS = { month: "This month", last_month: "Last month", d90: "Last 90 days", ytd: "Year to date" } as const;
type Period = keyof typeof PERIODS;

function range(p: Period, today: string): [string, string] {
  const y = today.slice(0, 4), m = Number(today.slice(5, 7));
  if (p === "last_month") {
    const start = m === 1 ? `${Number(y) - 1}-12-01` : `${y}-${String(m - 1).padStart(2, "0")}-01`;
    return [start, today.slice(0, 8) + "01"];
  }
  if (p === "d90") return [addDaysIso(today, -90), addDaysIso(today, 1)];
  if (p === "ytd") return [`${y}-01-01`, addDaysIso(today, 1)];
  return [today.slice(0, 8) + "01", addDaysIso(today, 1)];
}

interface Group { key: string; label: string; href?: string; loads: number; rev: number; gross: number; net: number }

function group<T>(items: T[], keyOf: (t: T) => { key: string; label: string; href?: string }, fin: (t: T) => FinRow | undefined): Group[] {
  const m = new Map<string, Group>();
  for (const it of items) {
    const k = keyOf(it), f = fin(it);
    const g = m.get(k.key) ?? { ...k, loads: 0, rev: 0, gross: 0, net: 0 };
    g.loads++; g.rev += f?.revenue_cents ?? 0; g.gross += f?.gross_profit_cents ?? 0; g.net += f?.net_profit_cents ?? 0;
    m.set(k.key, g);
  }
  return [...m.values()].sort((a, b) => b.net - a.net);
}

function GroupTable({ rows, label }: { rows: Group[]; label: string }) {
  return (
    <Table head={[label, "Loads", "Revenue", "Gross profit", "Net profit", "Net margin"]} empty={rows.length === 0 && <Empty>No loads in this period.</Empty>}>
      {rows.slice(0, 25).map((g) => (
        <tr key={g.key}>
          <td className="px-3 py-2">{g.href ? <Link className="text-brand-700 hover:underline" href={g.href}>{g.label}</Link> : g.label}</td>
          <td className="num px-3 py-2 text-right">{g.loads}</td>
          <td className="num px-3 py-2 text-right">{formatCents(g.rev)}</td>
          <td className="num px-3 py-2 text-right">{formatCents(g.gross)}</td>
          <td className={`num px-3 py-2 text-right ${g.net < 0 ? "text-red-700" : ""}`}>{formatCents(g.net)}</td>
          <td className="num px-3 py-2 text-right">{formatBp(marginBp(g.net, g.rev))}</td>
        </tr>
      ))}
    </Table>
  );
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  await requireOrg();
  const raw = (await searchParams).period;
  const period: Period = raw && raw in PERIODS ? (raw as Period) : "month";
  const today = new Date().toISOString().slice(0, 10);
  const [from, to] = range(period, today);
  const supabase = await createClient();
  const { data } = await supabase.from("loads")
    .select("id, load_number, customer:companies!loads_customer_id_org_id_fkey(id,name), carrier:companies!loads_carrier_id_org_id_fkey(id,name), stops(seq,type,city,state)")
    .gte("created_at", from).lt("created_at", to).neq("status", "cancelled").limit(5000);
  type R = { id: string; load_number: number; customer: { id: string; name: string } | null; carrier: { id: string; name: string } | null; stops: { seq: number; type: "pickup" | "delivery"; city: string; state: string }[] };
  const loads = (data ?? []) as unknown as R[];
  const fin = await financialsFor(loads.map((l) => l.id));
  const f = (l: R) => fin.get(l.id);

  let rev = 0, gross = 0, net = 0;
  for (const l of loads) { rev += f(l)?.revenue_cents ?? 0; gross += f(l)?.gross_profit_cents ?? 0; net += f(l)?.net_profit_cents ?? 0; }
  const byCustomer = group(loads, (l) => ({ key: l.customer?.id ?? "-", label: l.customer?.name ?? "No customer", href: l.customer ? `/customers/${l.customer.id}` : undefined }), f);
  const byCarrier = group(loads, (l) => ({ key: l.carrier?.id ?? "-", label: l.carrier?.name ?? "No carrier yet", href: l.carrier ? `/carriers/${l.carrier.id}` : undefined }), f);
  const byLane = group(loads, (l) => {
    const p = firstPickup(l as never), d = lastDelivery(l as never);
    const label = `${p?.state ?? "?"} → ${d?.state ?? "?"}`;
    return { key: label, label };
  }, f);
  const losers = loads.filter((l) => (f(l)?.net_profit_cents ?? 0) < 0).sort((a, b) => (f(a)?.net_profit_cents ?? 0) - (f(b)?.net_profit_cents ?? 0));

  return (
    <>
      <PageHeader title="Reports" subtitle={`Loads created ${from} to ${addDaysIso(to, -1)}, cancelled loads excluded.`} />
      <div className="mb-4 flex flex-wrap gap-1">
        {(Object.keys(PERIODS) as Period[]).map((k) => (
          <Link key={k} href={`/reports?period=${k}`} className={`rounded-md px-3 py-1.5 text-sm ${k === period ? "bg-slate-900 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"}`}>{PERIODS[k]}</Link>
        ))}
      </div>
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Loads" value={loads.length} />
        <Stat label="Revenue" value={formatCents(rev)} />
        <Stat label="Gross margin" value={formatBp(marginBp(gross, rev))} sub={formatCents(gross)} />
        <Stat label="Net margin" value={formatBp(marginBp(net, rev))} sub={formatCents(net)} tone={net < 0 ? "red" : "green"} />
      </div>
      <div className="space-y-4">
        <Card title="By customer"><GroupTable rows={byCustomer} label="Customer" /></Card>
        <Card title="By lane (state to state)"><GroupTable rows={byLane} label="Lane" /></Card>
        <Card title="By carrier"><GroupTable rows={byCarrier} label="Carrier" /></Card>
        <Card title="Loads that lost money">
          <Table head={["Load", "Customer", "Revenue", "Net profit"]} empty={losers.length === 0 && <Empty>No money-losing loads in this period.</Empty>}>
            {losers.slice(0, 25).map((l) => (
              <tr key={l.id}>
                <td className="px-3 py-2"><Link className="text-brand-700 hover:underline" href={`/loads/${l.id}`}>#{l.load_number}</Link></td>
                <td className="px-3 py-2">{l.customer?.name ?? "—"}</td>
                <td className="num px-3 py-2 text-right">{formatCents(f(l)?.revenue_cents ?? 0)}</td>
                <td className="num px-3 py-2 text-right text-red-700">{formatCents(f(l)?.net_profit_cents ?? 0)}</td>
              </tr>
            ))}
          </Table>
        </Card>
        <p className="text-xs text-slate-500">Net profit = what the customer pays you − carrier pay − your other costs entered on each load. Every number links back to the load where it comes from.</p>
      </div>
    </>
  );
}
