import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireOrg } from "@/lib/org";
import { financialsFor, lane, LOAD_SELECT, missingDocsFor, riskOf, type LoadRow } from "@/lib/queries";
import { addDaysIso, formatBp, formatCents, marginBp } from "@/lib/money";
import { STATUS_LABEL, STATUS_TONE } from "@/lib/labels";
import { Badge, Card, Empty, LinkButton, PageHeader, Stat, Table } from "@/components/ui";

export const metadata = { title: "Dashboard" };

const ACTIVE = ["quoted", "booked", "dispatched", "in_transit", "problem"] as const;

export default async function DashboardPage() {
  const org = await requireOrg();
  const supabase = await createClient();
  const today = new Date().toISOString().slice(0, 10);
  const monthStart = today.slice(0, 8) + "01";

  const [{ data: active }, { data: delivered }, { data: month }, { data: openInv }, { data: bills }] = await Promise.all([
    supabase.from("loads").select(LOAD_SELECT).in("status", [...ACTIVE]).order("load_number", { ascending: false }).limit(200),
    supabase.from("loads").select("id").eq("status", "delivered"),
    supabase.from("loads").select("id").gte("created_at", monthStart).neq("status", "cancelled"),
    supabase.from("invoice_balances").select("balance_cents, days_past_due").in("status", ["open", "partial"]),
    supabase.from("carrier_bills").select("amount_cents, due_on").is("paid_on", null),
  ]);

  const activeLoads = (active ?? []) as unknown as LoadRow[];
  const atRisk = activeLoads.map((l) => ({ l, risk: l.status === "problem" ? "Marked as problem" : riskOf(l) })).filter((x) => x.risk);

  const deliveredIds = (delivered ?? []).map((d) => d.id);
  const monthIds = (month ?? []).map((d) => d.id);
  const [missing, finDelivered, finMonth] = await Promise.all([
    missingDocsFor(deliveredIds), financialsFor(deliveredIds), financialsFor(monthIds),
  ]);
  const readyCount = deliveredIds.filter((id) => (missing.get(id) ?? []).length === 0).length;
  const deliveredValue = deliveredIds.reduce((s, id) => s + (finDelivered.get(id)?.revenue_cents ?? 0), 0);

  const arTotal = (openInv ?? []).reduce((s, i) => s + Number(i.balance_cents), 0);
  const arPastDue = (openInv ?? []).filter((i) => Number(i.days_past_due) > 0).reduce((s, i) => s + Number(i.balance_cents), 0);
  const weekEnd = addDaysIso(today, 7);
  const billsDue = (bills ?? []).filter((b) => b.due_on && b.due_on <= weekEnd);
  const billsDueTotal = billsDue.reduce((s, b) => s + Number(b.amount_cents), 0);

  let rev = 0, net = 0, gross = 0;
  for (const f of finMonth.values()) { rev += f.revenue_cents; net += f.net_profit_cents; gross += f.gross_profit_cents; }

  return (
    <>
      <PageHeader title={`Good to see you`} subtitle={`${org.orgName} · what needs attention today`}
        actions={<LinkButton href="/loads/new">New load</LinkButton>} />

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Active loads" value={activeLoads.length} sub={`${atRisk.length} need attention`} tone={atRisk.length ? "red" : undefined} />
        <Stat label="Delivered, not invoiced" value={formatCents(deliveredValue)} sub={`${deliveredIds.length} loads · ${readyCount} ready now`} tone={deliveredIds.length ? "amber" : undefined} />
        <Stat label="Open receivables" value={formatCents(arTotal)} sub={`${formatCents(arPastDue)} past due`} tone={arPastDue ? "red" : undefined} />
        <Stat label="Carrier bills due in 7 days" value={formatCents(billsDueTotal)} sub={`${billsDue.length} bills (incl. overdue)`} />
      </div>

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Stat label="Revenue, loads booked this month" value={formatCents(rev)} sub={`${monthIds.length} loads`} />
        <Stat label="Gross margin this month" value={formatBp(marginBp(gross, rev))} sub={formatCents(gross)} />
        <Stat label="Net margin this month" value={formatBp(marginBp(net, rev))} sub={formatCents(net)} tone={net < 0 ? "red" : "green"} />
      </div>

      <Card title="Needs attention" actions={<Link href="/loads" className="text-sm text-brand-700 hover:underline">All loads</Link>}>
        <Table head={["Load", "Status", "Customer", "Lane", "Why"]} empty={atRisk.length === 0 && <Empty>Nothing late. Loads show up here when a pickup or delivery appointment passes without an update.</Empty>}>
          {atRisk.slice(0, 15).map(({ l, risk }) => (
            <tr key={l.id}>
              <td className="px-3 py-2"><Link className="text-brand-700 hover:underline" href={`/loads/${l.id}`}>#{l.load_number}</Link></td>
              <td className="px-3 py-2"><Badge tone={STATUS_TONE[l.status]}>{STATUS_LABEL[l.status]}</Badge></td>
              <td className="px-3 py-2">{l.customer?.name ?? "—"}</td>
              <td className="px-3 py-2 text-slate-600">{lane(l)}</td>
              <td className="px-3 py-2 text-red-700">{risk}</td>
            </tr>
          ))}
        </Table>
      </Card>
      {deliveredIds.length > 0 && (
        <p className="mt-4 text-sm text-slate-600">
          {readyCount > 0 ? <><Link href="/billing?tab=ready" className="text-brand-700 hover:underline">{readyCount} delivered loads are ready to invoice.</Link> </> : null}
          {deliveredIds.length - readyCount > 0 && <Link href="/billing?tab=blocked" className="text-brand-700 hover:underline">{deliveredIds.length - readyCount} are waiting on paperwork.</Link>}
        </p>
      )}
    </>
  );
}
