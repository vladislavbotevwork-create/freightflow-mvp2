import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { can, requireOrg } from "@/lib/org";
import { financialsFor, lane, LOAD_SELECT, missingDocsFor, type LoadRow } from "@/lib/queries";
import { AGING_BUCKETS, agingBucket, agingReport, formatCents } from "@/lib/money";
import { DOC_LABEL, formatDate, type DocType } from "@/lib/labels";
import { Badge, Button, Card, Empty, Input, PageHeader, Stat, Table, DownloadLink } from "@/components/ui";
import { approveCarrierBill, issueInvoices, payCarrierBill } from "./actions";

export const metadata = { title: "Billing" };

const TABS = { ready: "Ready to invoice", blocked: "Waiting on paperwork", ar: "Receivables", payables: "Carrier bills" } as const;
type Tab = keyof typeof TABS;

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const org = await requireOrg();
  const tab = ((await searchParams).tab ?? "ready") as Tab;
  const supabase = await createClient();
  const today = new Date().toISOString().slice(0, 10);

  const { data: delivered } = await supabase.from("loads").select(LOAD_SELECT).eq("status", "delivered").order("load_number");
  const dLoads = (delivered ?? []) as unknown as LoadRow[];
  const [fin, missing] = await Promise.all([financialsFor(dLoads.map((l) => l.id)), missingDocsFor(dLoads.map((l) => l.id))]);
  const ready = dLoads.filter((l) => (missing.get(l.id) ?? []).length === 0 && (fin.get(l.id)?.revenue_cents ?? 0) > 0);
  const blocked = dLoads.filter((l) => !ready.includes(l));

  const { data: open } = await supabase.from("invoice_balances").select("*").in("status", ["open", "partial"]).order("due_on");
  const invoices = (open ?? []).map((i) => ({ ...i, balance_cents: Number(i.balance_cents), total_cents: Number(i.total_cents) }));
  const custIds = [...new Set(invoices.map((i) => i.customer_id))];
  const { data: custs } = custIds.length ? await supabase.from("companies").select("id, name").in("id", custIds) : { data: [] };
  const custName = (id: string) => custs?.find((c) => c.id === id)?.name ?? "—";
  const aging = agingReport(invoices.map((i) => ({ customerId: i.customer_id, dueOn: i.due_on, balanceCents: i.balance_cents })), today);

  const { data: bills } = await supabase.from("carrier_bills").select("id, load_id, amount_cents, received_on, due_on, approved, quick_pay, reference, carrier:companies!carrier_bills_carrier_id_org_id_fkey(name), load:loads!carrier_bills_load_id_org_id_fkey(load_number)").is("paid_on", null).order("due_on", { nullsFirst: false });
  const unpaidBills = (bills ?? []) as unknown as { id: string; load_id: string; amount_cents: number; received_on: string; due_on: string | null; approved: boolean; quick_pay: boolean; reference: string | null; carrier: { name: string } | null; load: { load_number: number } | null }[];
  const billsTotal = unpaidBills.reduce((s, b) => s + Number(b.amount_cents), 0);
  const readyTotal = ready.reduce((s, l) => s + (fin.get(l.id)?.revenue_cents ?? 0), 0);
  const blockedTotal = blocked.reduce((s, l) => s + (fin.get(l.id)?.revenue_cents ?? 0), 0);
  const overdue = aging.totals.total - aging.totals.current;

  return (
    <>
      <PageHeader title="Billing" subtitle="From delivered to paid: what to invoice, what's owed to you, and what you owe carriers."
        actions={<DownloadLink href="/export/invoices">Export invoices CSV</DownloadLink>} />
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Ready to invoice" value={formatCents(readyTotal)} sub={`${ready.length} loads`} tone={ready.length ? "amber" : undefined} />
        <Stat label="Delivered, waiting on paperwork" value={formatCents(blockedTotal)} sub={`${blocked.length} loads`} tone={blocked.length ? "red" : undefined} />
        <Stat label="Open receivables" value={formatCents(aging.totals.total)} sub={`${formatCents(overdue)} past due`} tone={overdue > 0 ? "red" : undefined} />
        <Stat label="Unpaid carrier bills" value={formatCents(billsTotal)} sub={`${unpaidBills.length} bills`} />
      </div>
      <div className="mb-4 flex flex-wrap gap-1">
        {(Object.keys(TABS) as Tab[]).map((k) => (
          <Link key={k} href={`/billing?tab=${k}`} className={`rounded-md px-3 py-1.5 text-sm ${k === tab ? "bg-slate-900 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"}`}>{TABS[k]}</Link>
        ))}
      </div>

      {tab === "ready" && (
        <Card title="Delivered loads with complete paperwork">
          <form action={issueInvoices}>
            <Table head={["", "Load", "Customer", "Lane", "Delivered", "Amount"]} empty={ready.length === 0 && <Empty>Nothing waiting. Delivered loads appear here once their POD and BOL are uploaded.</Empty>}>
              {ready.map((l) => (
                <tr key={l.id}>
                  <td className="px-3 py-2">{can.bill(org.role) && <input type="checkbox" name="load_id" value={l.id} defaultChecked aria-label={`Invoice load ${l.load_number}`} />}</td>
                  <td className="px-3 py-2"><Link className="text-brand-700 hover:underline" href={`/loads/${l.id}`}>#{l.load_number}</Link></td>
                  <td className="px-3 py-2">{l.customer?.name}</td>
                  <td className="px-3 py-2 text-slate-600">{lane(l)}</td>
                  <td className="px-3 py-2 text-slate-600">{formatDate(l.stops?.find((s) => s.type === "delivery" && s.actual_at)?.actual_at)}</td>
                  <td className="num px-3 py-2 text-right">{formatCents(fin.get(l.id)?.revenue_cents ?? 0)}</td>
                </tr>
              ))}
            </Table>
            {ready.length > 0 && can.bill(org.role) && <div className="mt-3 flex justify-end"><Button>Create selected invoices</Button></div>}
          </form>
        </Card>
      )}

      {tab === "blocked" && (
        <Card title="Delivered, but can't invoice yet">
          <Table head={["Load", "Customer", "Lane", "Missing", "Amount"]} empty={blocked.length === 0 && <Empty>No delivered loads are waiting on paperwork.</Empty>}>
            {blocked.map((l) => (
              <tr key={l.id}>
                <td className="px-3 py-2"><Link className="text-brand-700 hover:underline" href={`/loads/${l.id}`}>#{l.load_number}</Link></td>
                <td className="px-3 py-2">{l.customer?.name ?? "—"}</td>
                <td className="px-3 py-2 text-slate-600">{lane(l)}</td>
                <td className="px-3 py-2"><Badge tone="amber">{(missing.get(l.id) ?? []).map((d) => DOC_LABEL[d as DocType]).join(", ") || "Customer charges"}</Badge></td>
                <td className="num px-3 py-2 text-right">{formatCents(fin.get(l.id)?.revenue_cents ?? 0)}</td>
              </tr>
            ))}
          </Table>
        </Card>
      )}

      {tab === "ar" && (
        <div className="space-y-4">
          <Card title="Aging by customer">
            <Table head={["Customer", "Current", "1–30", "31–60", "61–90", "90+", "Total"]} empty={aging.byCustomer.size === 0 && <Empty>No open invoices.</Empty>}>
              {[...aging.byCustomer.entries()].sort((a, b) => b[1].total - a[1].total).map(([cid, r]) => (
                <tr key={cid}>
                  <td className="px-3 py-2"><Link className="text-brand-700 hover:underline" href={`/customers/${cid}`}>{custName(cid)}</Link></td>
                  {AGING_BUCKETS.map((b) => <td key={b} className={`num px-3 py-2 text-right ${b !== "current" && r[b] > 0 ? "text-red-700" : ""}`}>{r[b] ? formatCents(r[b]) : "—"}</td>)}
                  <td className="num px-3 py-2 text-right font-medium">{formatCents(r.total)}</td>
                </tr>
              ))}
              {aging.byCustomer.size > 0 && (
                <tr className="font-semibold"><td className="px-3 py-2">Total</td>{AGING_BUCKETS.map((b) => <td key={b} className="num px-3 py-2 text-right">{formatCents(aging.totals[b])}</td>)}<td className="num px-3 py-2 text-right">{formatCents(aging.totals.total)}</td></tr>
              )}
            </Table>
          </Card>
          <Card title="Open invoices">
            <Table head={["Invoice", "Customer", "Issued", "Due", "Status", "Total", "Balance"]} empty={invoices.length === 0 && <Empty>No open invoices.</Empty>}>
              {invoices.map((i) => {
                const b = agingBucket(i.due_on, today);
                return (
                  <tr key={i.invoice_id}>
                    <td className="px-3 py-2"><Link className="text-brand-700 hover:underline" href={`/invoices/${i.invoice_id}`}>{i.number}</Link></td>
                    <td className="px-3 py-2">{custName(i.customer_id)}</td>
                    <td className="px-3 py-2 text-slate-600">{formatDate(i.issued_on)}</td>
                    <td className="px-3 py-2 text-slate-600">{formatDate(i.due_on)}</td>
                    <td className="px-3 py-2">{b === "current" ? <Badge>{i.sent_at ? "Sent" : "Not sent"}</Badge> : <Badge tone="red">{b} days late</Badge>}</td>
                    <td className="num px-3 py-2 text-right">{formatCents(i.total_cents)}</td>
                    <td className="num px-3 py-2 text-right font-medium">{formatCents(i.balance_cents)}</td>
                  </tr>
                );
              })}
            </Table>
          </Card>
        </div>
      )}

      {tab === "payables" && (
        <Card title="Unpaid carrier bills">
          <Table head={["Load", "Carrier", "Invoice #", "Received", "Due", "Amount", ""]} empty={unpaidBills.length === 0 && <Empty>No unpaid carrier bills. Enter bills on the load page when the carrier invoices you.</Empty>}>
            {unpaidBills.map((b) => (
              <tr key={b.id}>
                <td className="px-3 py-2"><Link className="text-brand-700 hover:underline" href={`/loads/${b.load_id}`}>#{b.load?.load_number}</Link></td>
                <td className="px-3 py-2">{b.carrier?.name}{b.quick_pay && <> <Badge tone="violet">Quick pay</Badge></>}</td>
                <td className="px-3 py-2 text-slate-600">{b.reference ?? "—"}</td>
                <td className="px-3 py-2 text-slate-600">{formatDate(b.received_on)}</td>
                <td className={`px-3 py-2 ${b.due_on && b.due_on < today ? "text-red-700" : "text-slate-600"}`}>{formatDate(b.due_on)}</td>
                <td className="num px-3 py-2 text-right">{formatCents(Number(b.amount_cents))}</td>
                <td className="px-3 py-2 text-right">
                  {can.bill(org.role) && (b.approved
                    ? <form action={payCarrierBill.bind(null, b.id)} className="flex justify-end gap-2"><Input type="date" name="paid_on" defaultValue={today} className="w-36" aria-label="Paid on" /><Button variant="secondary">Mark paid</Button></form>
                    : <form action={approveCarrierBill.bind(null, b.id)}><Button variant="secondary">Approve</Button></form>)}
                </td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
    </>
  );
}
