import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { can, requireOrg } from "@/lib/org";
import { financialsFor, lane, LOAD_SELECT, type LoadRow } from "@/lib/queries";
import { formatBp, formatCents, marginBp } from "@/lib/money";
import { DOC_LABEL, DOC_TYPES, STATUS_LABEL, STATUS_TONE, formatDate, formatDateTime } from "@/lib/labels";
import { snapshotWarnings } from "@/lib/fmcsa/parse";
import { Badge, Button, Card, Empty, ErrorNote, Input, LinkButton, PageHeader, Stat, Table, DownloadLink } from "@/components/ui";
import { deleteCompany, deleteContact, saveCustomerDocRequirements } from "./actions";
import { CompanyForm, ContactForm, FmcsaButton, type CompanyData } from "./forms";

type Kind = "customer" | "carrier";
const PATH: Record<Kind, string> = { customer: "/customers", carrier: "/carriers" };
const TITLE: Record<Kind, string> = { customer: "Customers", carrier: "Carriers" };

export async function CompanyList({ kind, q }: { kind: Kind; q?: string }) {
  await requireOrg();
  const supabase = await createClient();
  const fk = kind === "customer" ? "loads!loads_customer_id_org_id_fkey" : "loads!loads_carrier_id_org_id_fkey";
  let query = supabase.from("companies").select(`id, name, mc_number, dot_number, city, state, phone, email, loads:${fk}(count)`).in("type", [kind, "both"]).order("name").limit(500);
  if (q) query = query.or(`name.ilike.%${q.replace(/[%,()]/g, "")}%,mc_number.eq.${q.replace(/\D/g, "") || "0"}`);
  const { data } = await query;
  const rows = (data ?? []) as unknown as { id: string; name: string; mc_number: string | null; dot_number: string | null; city: string | null; state: string | null; phone: string | null; email: string | null; loads: { count: number }[] }[];
  return (
    <>
      <PageHeader title={TITLE[kind]} subtitle={kind === "customer" ? "Shippers you haul for." : "Carriers you tender loads to."}
        actions={<div className="flex gap-2">
          <DownloadLink href={`/export/${kind}s`}>Export CSV</DownloadLink>
          <LinkButton variant="secondary" href={`${PATH[kind]}/import`}>Import CSV</LinkButton>
          <LinkButton href={`${PATH[kind]}/new`}>New {kind}</LinkButton>
        </div>} />
      <Card>
        <form className="mb-3 flex max-w-md gap-2">
          <Input name="q" defaultValue={q} placeholder={kind === "carrier" ? "Search name or MC number" : "Search name"} aria-label="Search" />
          <Button variant="secondary">Search</Button>
        </form>
        <Table head={["Name", "MC", "Location", "Phone", "Email", "Loads"]} empty={rows.length === 0 && <Empty>No {TITLE[kind].toLowerCase()} yet. They&apos;re also created when you type a new name on a load.</Empty>}>
          {rows.map((c) => (
            <tr key={c.id}>
              <td className="px-3 py-2"><Link className="font-medium text-brand-700 hover:underline" href={`${PATH[kind]}/${c.id}`}>{c.name}</Link></td>
              <td className="px-3 py-2 text-slate-600">{c.mc_number ?? "—"}</td>
              <td className="px-3 py-2 text-slate-600">{[c.city, c.state].filter(Boolean).join(", ") || "—"}</td>
              <td className="px-3 py-2 text-slate-600">{c.phone ?? "—"}</td>
              <td className="px-3 py-2 text-slate-600">{c.email ?? "—"}</td>
              <td className="num px-3 py-2 text-right">{c.loads?.[0]?.count ?? 0}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}

export async function NewCompany({ kind }: { kind: Kind }) {
  await requireOrg();
  return (
    <>
      <PageHeader title={`New ${kind}`} />
      <div className="max-w-3xl"><CompanyForm defaultType={kind} /></div>
    </>
  );
}

export async function CompanyDetail({ kind, id, error }: { kind: Kind; id: string; error?: string }) {
  const org = await requireOrg();
  const supabase = await createClient();
  const { data: company } = await supabase.from("companies").select("*").eq("id", id).maybeSingle();
  if (!company) notFound();
  const c = company as CompanyData;

  const loadCol = kind === "customer" ? "customer_id" : "carrier_id";
  const [{ data: loadData }, { data: contacts }, { data: snapshot }, { data: reqs }, { data: openInv }, { data: bills }] = await Promise.all([
    supabase.from("loads").select(LOAD_SELECT).eq(loadCol, id).order("load_number", { ascending: false }).limit(50),
    supabase.from("contacts").select("id, name, title, email, phone").eq("company_id", id).order("name"),
    kind === "carrier" ? supabase.from("carrier_snapshots").select("*").eq("company_id", id).order("fetched_at", { ascending: false }).limit(1).maybeSingle() : Promise.resolve({ data: null }),
    kind === "customer" ? supabase.from("doc_requirements").select("doc_type").eq("customer_id", id) : Promise.resolve({ data: [] as { doc_type: string }[] }),
    kind === "customer" ? supabase.from("invoice_balances").select("id, number, due_on, balance_cents, days_past_due").eq("customer_id", id).in("status", ["open", "partial"]).order("due_on") : Promise.resolve({ data: [] }),
    kind === "carrier" ? supabase.from("carrier_bills").select("amount_cents").eq("carrier_id", id).is("paid_on", null) : Promise.resolve({ data: [] }),
  ]);
  const loads = (loadData ?? []) as unknown as LoadRow[];
  const fin = await financialsFor(loads.map((l) => l.id));
  let rev = 0, net = 0;
  for (const l of loads) if (l.status !== "cancelled") { rev += fin.get(l.id)?.revenue_cents ?? 0; net += fin.get(l.id)?.net_profit_cents ?? 0; }
  const ar = (openInv ?? []) as { id: string; number: string; due_on: string; balance_cents: number; days_past_due: number }[];
  const arTotal = ar.reduce((s, i) => s + Number(i.balance_cents), 0);
  const arPastDue = ar.filter((i) => Number(i.days_past_due) > 0).reduce((s, i) => s + Number(i.balance_cents), 0);
  const owed = ((bills ?? []) as { amount_cents: number }[]).reduce((s, b) => s + Number(b.amount_cents), 0);
  const reqSet = new Set((reqs ?? []).map((r) => r.doc_type));
  const warnings = snapshot ? snapshotWarnings(snapshot) : [];

  return (
    <>
      <PageHeader title={c.name} subtitle={<>{c.mc_number ? `MC ${c.mc_number}` : "No MC on file"}{c.dot_number ? ` · DOT ${c.dot_number}` : ""}</>}
        actions={<LinkButton variant="secondary" href={PATH[kind]}>All {TITLE[kind].toLowerCase()}</LinkButton>} />
      <ErrorNote message={error} />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Stat label={`Revenue, last ${loads.length} loads`} value={formatCents(rev)} />
        <Stat label="Net margin" value={formatBp(marginBp(net, rev))} sub={formatCents(net)} />
        {kind === "customer"
          ? <Stat label="Open receivables" value={formatCents(arTotal)} sub={`${formatCents(arPastDue)} past due`} tone={arPastDue ? "red" : undefined} />
          : <Stat label="You owe (unpaid bills)" value={formatCents(owed)} />}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-4">
          <Card title="Loads">
            <Table head={["Load", "Status", "Lane", "Created", "Revenue", "Net"]} empty={loads.length === 0 && <Empty>No loads yet.</Empty>}>
              {loads.map((l) => (
                <tr key={l.id}>
                  <td className="px-3 py-2"><Link className="text-brand-700 hover:underline" href={`/loads/${l.id}`}>#{l.load_number}</Link></td>
                  <td className="px-3 py-2"><Badge tone={STATUS_TONE[l.status]}>{STATUS_LABEL[l.status]}</Badge></td>
                  <td className="px-3 py-2 text-slate-600">{lane(l)}</td>
                  <td className="px-3 py-2 text-slate-600">{formatDate(l.created_at)}</td>
                  <td className="num px-3 py-2 text-right">{formatCents(fin.get(l.id)?.revenue_cents ?? 0)}</td>
                  <td className="num px-3 py-2 text-right">{formatCents(fin.get(l.id)?.net_profit_cents ?? 0)}</td>
                </tr>
              ))}
            </Table>
          </Card>
          {kind === "customer" && ar.length > 0 && (
            <Card title="Open invoices">
              <Table head={["Invoice", "Due", "Days past due", "Balance"]}>
                {ar.map((i) => (
                  <tr key={i.id}>
                    <td className="px-3 py-2"><Link className="text-brand-700 hover:underline" href={`/invoices/${i.id}`}>{i.number}</Link></td>
                    <td className="px-3 py-2">{formatDate(i.due_on)}</td>
                    <td className={`num px-3 py-2 text-right ${Number(i.days_past_due) > 0 ? "text-red-700" : ""}`}>{Math.max(0, Number(i.days_past_due))}</td>
                    <td className="num px-3 py-2 text-right">{formatCents(Number(i.balance_cents))}</td>
                  </tr>
                ))}
              </Table>
            </Card>
          )}
          <CompanyForm company={c} defaultType={kind} editable={can.editCompanies(org.role)} />
        </div>

        <div className="space-y-4">
          {kind === "carrier" && (
            <Card title="FMCSA check">
              {snapshot ? (
                <div className="space-y-1 text-sm">
                  {warnings.length > 0
                    ? <div className="mb-2 rounded-md bg-red-50 p-2 text-red-700">{warnings.map((w) => <div key={w}>⚠ {w}</div>)}</div>
                    : <div className="mb-2 rounded-md bg-emerald-50 p-2 text-emerald-800">Nothing flagged in FMCSA data.</div>}
                  <div><span className="text-slate-500">Legal name:</span> {snapshot.legal_name ?? "—"}</div>
                  <div><span className="text-slate-500">Allowed to operate:</span> {snapshot.allowed_to_operate ?? "—"}</div>
                  <div><span className="text-slate-500">Out of service:</span> {snapshot.out_of_service ?? "—"}</div>
                  <div><span className="text-slate-500">Common authority:</span> {snapshot.common_authority_status ?? "—"}</div>
                  <div><span className="text-slate-500">Contract authority:</span> {snapshot.contract_authority_status ?? "—"}</div>
                  <div><span className="text-slate-500">Liability insurance (BIPD):</span> {snapshot.bipd_insurance_on_file ?? "—"}</div>
                  <p className="pt-1 text-xs text-slate-500">Checked {formatDateTime(snapshot.fetched_at)} from FMCSA public data. This is a starting point, not fraud protection: confirm the carrier&apos;s identity and insurance certificate yourself.</p>
                </div>
              ) : <p className="mb-3 text-sm text-slate-500">No FMCSA check yet.</p>}
              {can.editLoads(org.role) && <div className="mt-3"><FmcsaButton companyId={id} /></div>}
            </Card>
          )}
          {kind === "customer" && (
            <Card title="Paperwork needed to invoice">
              <form action={saveCustomerDocRequirements.bind(null, id)} className="space-y-2 text-sm">
                <p className="text-xs text-slate-500">Leave all unchecked to use your company default (Settings).</p>
                {DOC_TYPES.map((t) => (
                  <label key={t} className="flex items-center gap-2">
                    <input type="checkbox" name="doc_type" value={t} defaultChecked={reqSet.has(t)} disabled={!can.admin(org.role)} /> {DOC_LABEL[t]}
                  </label>
                ))}
                {can.admin(org.role) && <Button variant="secondary">Save requirements</Button>}
              </form>
            </Card>
          )}
          <Card title="Contacts">
            <ul className="divide-y divide-slate-100 text-sm">
              {(contacts ?? []).map((ct) => (
                <li key={ct.id} className="flex items-start justify-between gap-2 py-2">
                  <div>
                    <div className="font-medium">{ct.name}{ct.title && <span className="font-normal text-slate-500"> · {ct.title}</span>}</div>
                    <div className="text-slate-600">{[ct.email, ct.phone].filter(Boolean).join(" · ")}</div>
                  </div>
                  {can.editCompanies(org.role) && <form action={deleteContact.bind(null, ct.id, id)}><Button variant="ghost" className="px-2 py-1 text-xs">Remove</Button></form>}
                </li>
              ))}
              {(contacts ?? []).length === 0 && <li className="py-2 text-slate-500">No contacts yet.</li>}
            </ul>
            {can.editCompanies(org.role) && <ContactForm companyId={id} />}
          </Card>
          {can.admin(org.role) && (
            <form action={deleteCompany.bind(null, id, kind)}>
              <Button variant="danger" className="w-full">Delete {kind}</Button>
            </form>
          )}
        </div>
      </div>
    </>
  );
}
