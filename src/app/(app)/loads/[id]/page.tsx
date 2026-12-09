import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { can, requireOrg } from "@/lib/org";
import { companiesOfType, LOAD_SELECT, lane, riskOf, sortedStops, teamOptions, type LoadRow } from "@/lib/queries";
import { complianceFor } from "@/lib/compliance";
import { computeLoadFinancials, formatCents, type Charge } from "@/lib/money";
import { DOC_LABEL, STATUS_LABEL, STATUS_TONE, expiryState, expiryText, formatDate, formatDateTime, type DocType } from "@/lib/labels";
import { Badge, Card, PageHeader, Button } from "@/components/ui";
import { MoneyCard } from "./money-card";
import { DocumentsCard } from "./documents-card";
import { DetailsForm, PeopleCard, StatusForm, StopsCard, CarrierBillForm } from "./forms";
import { duplicateLoad } from "../actions";
import { issueInvoiceFromLoad } from "@/app/(app)/billing/actions";

export default async function LoadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const org = await requireOrg();
  const supabase = await createClient();
  const { data } = await supabase.from("loads").select(LOAD_SELECT).eq("id", id).maybeSingle();
  if (!data) notFound();
  const load = data as unknown as LoadRow;

  const [charges, docs, docStatus, invoice, bill, events, customers, carriers, snapshot] = await Promise.all([
    supabase.from("load_charges").select("id, side, kind, amount_cents, description").eq("load_id", id).order("created_at"),
    supabase.from("documents").select("id, type, status, file_name, storage_path, uploaded_at, size_bytes").eq("load_id", id).order("uploaded_at", { ascending: false }),
    supabase.from("load_doc_status").select("missing_docs").eq("load_id", id).maybeSingle(),
    supabase.from("invoice_balances").select("*").eq("load_id", id).is("voided_at", null).maybeSingle(),
    supabase.from("carrier_bills").select("*").eq("load_id", id).maybeSingle(),
    supabase.from("audit_events").select("id, entity, action, at, actor_id, before, after").eq("load_id", id).order("at", { ascending: false }).limit(40),
    companiesOfType("customer"),
    companiesOfType("carrier"),
    load.carrier_id
      ? supabase.from("carrier_snapshots").select("*").eq("company_id", load.carrier_id).order("fetched_at", { ascending: false }).limit(1).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const [team, comp, trucksRes] = await Promise.all([
    teamOptions(org.orgId),
    complianceFor(load.carrier_id ? [load.carrier_id] : []),
    load.carrier_id
      ? supabase.from("trucks").select("id, unit_number, plate, vin, kind, active, insurance_expires_on").eq("carrier_id", load.carrier_id).order("unit_number")
      : Promise.resolve({ data: [] as { id: string; unit_number: string | null; plate: string | null; vin: string | null; kind: string; active: boolean; insurance_expires_on: string | null }[] }),
  ]);
  const truckRows = trucksRes.data ?? [];
  const trucks = truckRows.filter((t) => t.active || t.id === load.truck_id).map((t) => ({
    id: t.id, expired: expiryState(t.insurance_expires_on).state === "expired",
    label: [t.unit_number ? `Unit ${t.unit_number}` : null, t.plate ? `Plate ${t.plate}` : null, !t.unit_number && !t.plate && t.vin ? `VIN …${t.vin.slice(-6)}` : null].filter(Boolean).join(" · "),
  }));
  const assignedTruck = truckRows.find((t) => t.id === load.truck_id);
  const carrierComp = load.carrier_id ? comp.get(load.carrier_id) : undefined;
  const chargeRows = (charges.data ?? []).map((c) => ({ ...c, amount_cents: Number(c.amount_cents) }));
  const fin = computeLoadFinancials(chargeRows as Charge[]);
  const missing = (docStatus.data?.missing_docs ?? []) as DocType[];
  const risk = riskOf(load);
  const actorIds = [...new Set((events.data ?? []).map((e) => e.actor_id).filter(Boolean))] as string[];
  const { data: actors } = actorIds.length ? await supabase.from("profiles").select("user_id, full_name").in("user_id", actorIds) : { data: [] };
  const who = (uid: string | null) => actors?.find((a) => a.user_id === uid)?.full_name ?? "System";

  // signed URLs for documents (10 minutes)
  const signed = new Map<string, string>();
  if (docs.data?.length) {
    const { data: urls } = await supabase.storage.from("documents").createSignedUrls(docs.data.map((d) => d.storage_path), 600);
    urls?.forEach((u) => u.path && u.signedUrl && signed.set(u.path, u.signedUrl));
  }

  const readyToInvoice = load.status === "delivered" && missing.length === 0 && fin.revenueCents > 0;

  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-3">Load #{load.load_number} <Badge tone={STATUS_TONE[load.status]}>{STATUS_LABEL[load.status]}</Badge>{risk && <Badge tone="red">{risk}</Badge>}</span>}
        subtitle={`${load.customer?.name ?? "No customer"} · ${lane(load)} · created ${formatDate(load.created_at)}`}
        actions={<>
          {can.editLoads(org.role) && <StatusForm loadId={id} status={load.status} />}
          {can.editLoads(org.role) && <form action={duplicateLoad.bind(null, id)}><Button variant="secondary">Duplicate</Button></form>}
        </>}
      />

      {load.status === "delivered" && (
        <div className={`mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg px-4 py-3 text-sm ${readyToInvoice ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-900"}`}>
          <span>{readyToInvoice ? "Delivered and paperwork complete. Ready to invoice." : `Delivered, but can't invoice yet: ${missing.length ? `missing ${missing.map((d) => DOC_LABEL[d]).join(", ")}` : "no customer charges"}.`}</span>
          {readyToInvoice && can.bill(org.role) && <form action={issueInvoiceFromLoad.bind(null, id)}><Button>Create invoice {formatCents(fin.revenueCents)}</Button></form>}
        </div>
      )}
      {invoice.data && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-100 px-4 py-3 text-sm">
          <span>Invoice <b>{invoice.data.number}</b> · {formatCents(Number(invoice.data.total_cents))} · due {formatDate(invoice.data.due_on)} · balance {formatCents(Number(invoice.data.balance_cents))}</span>
          <Link href={`/invoices/${invoice.data.invoice_id}`} className="font-medium text-brand-700 hover:underline">Open invoice</Link>
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[1fr_400px]">
        <div className="space-y-4">
          <StopsCard loadId={id} stops={sortedStops(load)} editable={can.editLoads(org.role)} />
          <PeopleCard loadId={id} load={load} team={team} editable={can.editLoads(org.role)} />
          <DetailsForm loadId={id} load={load} customers={customers} carriers={carriers} trucks={trucks} editable={can.editLoads(org.role)} />
          {load.carrier && (
            <Card title="Carrier check" actions={<Link className="text-xs text-brand-700 hover:underline" href={`/carriers/${load.carrier.id}`}>Carrier profile</Link>}>
              {carrierComp && (carrierComp.issues.length > 0
                ? <div className={`mb-3 rounded-md px-3 py-2 text-sm ${carrierComp.state === "soon" ? "bg-amber-50 text-amber-900" : "bg-red-50 text-red-800"}`}>{carrierComp.issues.map((i) => <div key={i}>⚠ {i}</div>)}</div>
                : <div className="mb-3 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Carrier insurance on file is current.</div>)}
              {assignedTruck && (
                <p className={`mb-3 text-sm ${expiryState(assignedTruck.insurance_expires_on).state === "expired" ? "text-red-700" : "text-slate-700"}`}>
                  Truck {assignedTruck.unit_number ?? assignedTruck.plate ?? ""}: {expiryText(assignedTruck.insurance_expires_on).toLowerCase()}
                </p>
              )}
              {snapshot.data ? (
                <div className="grid gap-2 text-sm sm:grid-cols-2">
                  <div><span className="text-slate-500">Legal name:</span> {snapshot.data.legal_name ?? "—"}</div>
                  <div><span className="text-slate-500">Allowed to operate:</span> {snapshot.data.allowed_to_operate ?? "—"}</div>
                  <div><span className="text-slate-500">Common authority:</span> {snapshot.data.common_authority_status ?? "—"}</div>
                  <div><span className="text-slate-500">Insurance on file (BIPD):</span> {snapshot.data.bipd_insurance_on_file ?? "—"}</div>
                  <p className="text-xs text-slate-500 sm:col-span-2">FMCSA data as of {formatDateTime(snapshot.data.fetched_at)}. Informational only; it does not verify identity or prevent fraud.</p>
                </div>
              ) : <p className="text-sm text-slate-500">No FMCSA check on file for {load.carrier.name}. Run one from the carrier profile.</p>}
            </Card>
          )}
          <Card title="Activity">
            <ol className="space-y-2 text-sm">
              {(events.data ?? []).map((e) => (
                <li key={e.id} className="flex gap-3"><span className="num w-32 shrink-0 text-xs text-slate-500">{formatDateTime(e.at)}</span><span>{who(e.actor_id)} {describe(e)}</span></li>
              ))}
              {!events.data?.length && <li className="text-slate-500">No activity yet.</li>}
            </ol>
          </Card>
        </div>
        <div className="space-y-4">
          <MoneyCard loadId={id} charges={chargeRows} fin={fin} editable={can.editCharges(org.role) && !["invoiced", "paid"].includes(load.status)} />
          <DocumentsCard loadId={id} missing={missing} canUpload={can.upload(org.role)} canDelete={can.admin(org.role)}
            docs={(docs.data ?? []).map((d) => ({ ...d, url: signed.get(d.storage_path) ?? null }))} />
          {load.carrier_id && (
            <CarrierBillForm loadId={id} carrierId={load.carrier_id} carrierCostCents={fin.carrierCostCents} bill={bill.data} editable={can.bill(org.role)} />
          )}
        </div>
      </div>
    </>
  );
}

type Ev = { entity: string; action: string; before: Record<string, unknown> | null; after: Record<string, unknown> | null };
function describe(e: Ev): string {
  const a = e.after ?? {}, b = e.before ?? {};
  if (e.entity === "loads" && e.action === "insert") return "created the load";
  if (e.entity === "loads" && e.action === "update") {
    if (a.status !== b.status) return `changed status ${STATUS_LABEL[b.status as keyof typeof STATUS_LABEL] ?? b.status} → ${STATUS_LABEL[a.status as keyof typeof STATUS_LABEL] ?? a.status}`;
    const changed = Object.keys(a).filter((k) => !["updated_at"].includes(k) && JSON.stringify(a[k]) !== JSON.stringify(b[k]));
    return `updated ${changed.join(", ").replace(/_/g, " ").replace(/ id\b/g, "").replace("rep user", "sold by") || "the load"}`;
  }
  if (e.entity === "load_charges") {
    const c = (e.action === "delete" ? b : a) as { side?: string; kind?: string; amount_cents?: number };
    const verb = e.action === "insert" ? "added" : e.action === "delete" ? "removed" : "changed";
    return `${verb} ${c.side} charge ${c.kind} ${formatCents(Number(c.amount_cents ?? 0))}`;
  }
  if (e.entity === "documents") {
    const d = (e.action === "delete" ? b : a) as { type?: DocType; file_name?: string; status?: string };
    if (e.action === "update") return `marked ${DOC_LABEL[d.type!] ?? "document"} as ${d.status}`;
    return `${e.action === "insert" ? "uploaded" : "deleted"} ${DOC_LABEL[d.type!] ?? "document"} (${d.file_name})`;
  }
  if (e.entity === "load_dispatchers") return `${e.action === "insert" ? "added" : "removed"} a responsible dispatcher`;
  if (e.entity === "stops") return `${e.action === "insert" ? "added" : e.action === "delete" ? "removed" : "updated"} a stop`;
  if (e.entity === "invoices") return `${e.action === "insert" ? "issued" : "updated"} invoice ${(a.number ?? b.number) as string}`;
  if (e.entity === "invoice_payments") return `recorded a payment of ${formatCents(Number((a.amount_cents ?? b.amount_cents) as number))}`;
  if (e.entity === "carrier_bills") return `${e.action === "insert" ? "entered" : "updated"} the carrier bill`;
  return `${e.action} ${e.entity}`;
}
