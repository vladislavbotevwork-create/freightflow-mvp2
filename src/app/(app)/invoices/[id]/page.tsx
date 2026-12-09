import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { can, requireOrg } from "@/lib/org";
import { formatCents } from "@/lib/money";
import { KIND_LABEL, formatDate } from "@/lib/labels";
import { Badge, Button } from "@/components/ui";
import { markInvoiceSent, voidInvoice } from "@/app/(app)/billing/actions";
import { PaymentForm, PrintButton } from "./client";

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const org = await requireOrg();
  const supabase = await createClient();
  const { data: inv } = await supabase.from("invoice_balances").select("*").eq("invoice_id", id).maybeSingle();
  if (!inv) notFound();
  const [{ data: o }, { data: cust }, { data: load }, { data: charges }, { data: payments }, { data: pod }] = await Promise.all([
    supabase.from("organizations").select("name, mc_number, address, phone, email").eq("id", inv.org_id).single(),
    supabase.from("companies").select("name, address, city, state, email").eq("id", inv.customer_id).single(),
    supabase.from("loads").select("load_number, customer_ref, po_number, bol_number, stops(seq,type,city,state,actual_at,window_start)").eq("id", inv.load_id).single(),
    supabase.from("load_charges").select("kind, description, amount_cents").eq("load_id", inv.load_id).eq("side", "customer").order("created_at"),
    supabase.from("invoice_payments").select("id, amount_cents, paid_on, method, reference").eq("invoice_id", id).order("paid_on"),
    supabase.from("documents").select("storage_path, file_name").eq("load_id", inv.load_id).eq("type", "pod").limit(1).maybeSingle(),
  ]);
  type S = { seq: number; type: string; city: string; state: string; actual_at: string | null; window_start: string | null };
  const stops = ((load?.stops ?? []) as S[]).sort((a, b) => a.seq - b.seq);
  const podUrl = pod ? (await supabase.storage.from("documents").createSignedUrl(pod.storage_path, 600)).data?.signedUrl : null;
  const balance = Number(inv.balance_cents);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href={`/loads/${inv.load_id}`} className="text-sm text-brand-700 hover:underline">← Load #{load?.load_number}</Link>
        <div className="flex flex-wrap gap-2">
          <PrintButton />
          {can.bill(org.role) && !inv.sent_at && inv.status !== "void" && <form action={markInvoiceSent.bind(null, id)}><Button variant="secondary">Mark as sent</Button></form>}
          {can.bill(org.role) && inv.status === "open" && <form action={voidInvoice.bind(null, id)}><Button variant="danger">Void</Button></form>}
        </div>
      </div>

      <article className="mx-auto max-w-3xl rounded-lg bg-white p-8 ring-1 ring-slate-200 print:ring-0">
        <header className="flex flex-wrap justify-between gap-6 border-b border-slate-200 pb-6">
          <div>
            <div className="text-xl font-semibold">{o?.name}</div>
            {o?.mc_number && <div className="text-sm text-slate-600">MC {o.mc_number}</div>}
            {o?.address && <div className="text-sm text-slate-600">{o.address}</div>}
            <div className="text-sm text-slate-600">{[o?.phone, o?.email].filter(Boolean).join(" · ")}</div>
          </div>
          <div className="text-right">
            <div className="text-2xl font-semibold">INVOICE</div>
            <div className="text-sm">{inv.number}</div>
            <div className="mt-2"><Badge tone={inv.status === "paid" ? "green" : inv.status === "void" ? "slate" : Number(inv.days_past_due) > 0 ? "red" : "blue"}>{inv.status === "open" && Number(inv.days_past_due) > 0 ? `${inv.days_past_due} days past due` : inv.status}</Badge></div>
          </div>
        </header>
        <section className="grid gap-6 py-6 text-sm sm:grid-cols-3">
          <div><div className="text-xs font-medium text-slate-500">Bill to</div><div className="font-medium">{cust?.name}</div><div className="text-slate-600">{[cust?.address, cust?.city, cust?.state].filter(Boolean).join(", ")}</div></div>
          <div><div className="text-xs font-medium text-slate-500">Dates</div><div>Issued {formatDate(inv.issued_on)}</div><div>Due {formatDate(inv.due_on)}</div></div>
          <div><div className="text-xs font-medium text-slate-500">References</div><div>Load #{load?.load_number}</div>{load?.customer_ref && <div>Ref {load.customer_ref}</div>}{load?.po_number && <div>PO {load.po_number}</div>}{load?.bol_number && <div>BOL {load.bol_number}</div>}</div>
        </section>
        <section className="mb-6 rounded-md bg-slate-50 p-3 text-sm">
          {stops.map((s) => <div key={s.seq}>{s.type === "pickup" ? "Pickup" : s.type === "warehouse" ? "Warehouse" : "Delivery"}: {s.city}, {s.state} · {formatDate(s.actual_at ?? s.window_start)}</div>)}
        </section>
        <table className="w-full text-sm">
          <thead><tr className="border-b border-slate-200 text-left text-xs text-slate-500"><th className="py-2">Description</th><th className="py-2 text-right">Amount</th></tr></thead>
          <tbody>
            {(charges ?? []).map((c, i) => <tr key={i} className="border-b border-slate-100"><td className="py-2">{KIND_LABEL[c.kind] ?? c.kind}{c.description ? ` — ${c.description}` : ""}</td><td className="num py-2 text-right">{formatCents(Number(c.amount_cents))}</td></tr>)}
          </tbody>
          <tfoot>
            <tr><td className="pt-3 text-right font-semibold">Total</td><td className="num pt-3 text-right font-semibold">{formatCents(Number(inv.total_cents))}</td></tr>
            {Number(inv.paid_cents) > 0 && <tr><td className="text-right text-slate-600">Paid</td><td className="num text-right text-slate-600">−{formatCents(Number(inv.paid_cents))}</td></tr>}
            <tr><td className="text-right font-semibold">Balance due</td><td className="num text-right text-lg font-semibold">{formatCents(balance)}</td></tr>
          </tfoot>
        </table>
        {podUrl && <p className="mt-6 text-xs text-slate-500 print:hidden">Proof of delivery: <a className="text-brand-700 underline" href={podUrl} target="_blank" rel="noreferrer">{pod?.file_name}</a> (attach it when you send this invoice)</p>}
      </article>

      <div className="mx-auto grid max-w-3xl gap-4 print:hidden sm:grid-cols-2">
        <div className="rounded-lg bg-white p-4 ring-1 ring-slate-200">
          <h2 className="mb-2 text-sm font-semibold">Payments</h2>
          <ul className="text-sm">
            {(payments ?? []).map((p) => <li key={p.id} className="flex justify-between border-b border-slate-100 py-1"><span>{formatDate(p.paid_on)} {p.method ?? ""} {p.reference ?? ""}</span><span className="num">{formatCents(Number(p.amount_cents))}</span></li>)}
            {!payments?.length && <li className="text-slate-500">No payments yet.</li>}
          </ul>
        </div>
        {can.bill(org.role) && balance > 0 && inv.status !== "void" && <PaymentForm invoiceId={id} balanceCents={balance} />}
      </div>
    </div>
  );
}
