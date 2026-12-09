import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { can, requireOrg } from "@/lib/org";
import { financialsFor, lane, LOAD_SELECT, teamOptions, type LoadRow } from "@/lib/queries";
import { complianceFor } from "@/lib/compliance";
import { complianceStatus } from "@/lib/compliance-status";
import { CarrierFilesCard, InsuranceCard, TrucksCard, type CarrierDoc, type Policy, type Truck } from "./compliance-forms";
import { formatBp, formatCents, marginBp } from "@/lib/money";
import { CATEGORY_LABEL, DOC_LABEL, DOC_TYPES, EXPIRY_TONE, LEAD_SOURCE_LABEL, RELATIONSHIP_LABEL, RELATIONSHIP_TONE, STATUS_LABEL, STATUS_TONE, formatDate, formatDateTime } from "@/lib/labels";
import { snapshotWarnings } from "@/lib/fmcsa/parse";
import { Badge, Button, Card, Empty, ErrorNote, Input, LinkButton, PageHeader, Stat, Table, DownloadLink } from "@/components/ui";
import { deleteCompany, deleteContact, saveCustomerDocRequirements } from "./actions";
import { CompanyForm, ContactForm, FmcsaButton, type CompanyData } from "./forms";

type Kind = "customer" | "carrier";
const PATH: Record<Kind, string> = { customer: "/customers", carrier: "/carriers" };
const TITLE: Record<Kind, string> = { customer: "Customers", carrier: "Carriers" };

const INS_TEXT = { none: "None on file", expired: "Expired", soon: "Expiring soon", ok: "Valid" } as const;

export async function CompanyList({ kind, q, alerts }: { kind: Kind; q?: string; alerts?: boolean }) {
  await requireOrg();
  const supabase = await createClient();
  const fk = kind === "customer" ? "loads!loads_customer_id_org_id_fkey" : "loads!loads_carrier_id_org_id_fkey";
  let query = supabase.from("companies").select(`id, name, mc_number, dot_number, city, state, phone, email, payment_terms_days, category, lead_source, relationship_status, loads:${fk}(count)`).in("type", [kind, "both"]).order("name").limit(500);
  if (q) query = query.or(`name.ilike.%${q.replace(/[%,()]/g, "")}%,mc_number.eq.${q.replace(/\D/g, "") || "0"}`);
  const { data } = await query;
  let rows = (data ?? []) as unknown as { id: string; name: string; mc_number: string | null; dot_number: string | null; city: string | null; state: string | null; phone: string | null; email: string | null; payment_terms_days: number | null; category: string | null; lead_source: string | null; relationship_status: string; loads: { count: number }[] }[];
  const comp = kind === "carrier" ? await complianceFor(rows.map((r) => r.id)) : new Map();
  if (alerts) rows = rows.filter((r) => ["expired", "soon"].includes(comp.get(r.id)?.state ?? ""));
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
          {kind === "carrier" && (alerts
            ? <LinkButton variant="secondary" href={PATH[kind]}>Show all</LinkButton>
            : <LinkButton variant="secondary" href={`${PATH[kind]}?alerts=1`}>Insurance alerts</LinkButton>)}
        </form>
        {kind === "customer" ? (
          <Table head={["Name", "Type", "Status", "Came from", "Location", "Pays in", "Loads"]} empty={rows.length === 0 && <Empty>No customers yet. They&apos;re also created when you type a new name on a load.</Empty>}>
            {rows.map((c) => (
              <tr key={c.id}>
                <td className="px-3 py-2"><Link className="font-medium text-brand-700 hover:underline" href={`${PATH[kind]}/${c.id}`}>{c.name}</Link></td>
                <td className="px-3 py-2 text-slate-600">{c.category ? CATEGORY_LABEL[c.category] : "—"}</td>
                <td className="px-3 py-2"><Badge tone={RELATIONSHIP_TONE[c.relationship_status] ?? "slate"}>{RELATIONSHIP_LABEL[c.relationship_status] ?? c.relationship_status}</Badge></td>
                <td className="px-3 py-2 text-slate-600">{c.lead_source ? LEAD_SOURCE_LABEL[c.lead_source] : "—"}</td>
                <td className="px-3 py-2 text-slate-600">{[c.city, c.state].filter(Boolean).join(", ") || "—"}</td>
                <td className="num px-3 py-2 text-slate-600">{c.payment_terms_days != null ? `${c.payment_terms_days} days` : "Default"}</td>
                <td className="num px-3 py-2 text-right">{c.loads?.[0]?.count ?? 0}</td>
              </tr>
            ))}
          </Table>
        ) : (
          <Table head={["Name", "MC", "Location", "Phone", "Insurance", "Trucks", "Loads"]} empty={rows.length === 0 && <Empty>{alerts ? "No insurance alerts. All carriers are covered for the next 30 days." : "No carriers yet. They\u2019re also created when you type a new name on a load."}</Empty>}>
            {rows.map((c) => {
              const cs = comp.get(c.id);
              return (
                <tr key={c.id}>
                  <td className="px-3 py-2"><Link className="font-medium text-brand-700 hover:underline" href={`${PATH[kind]}/${c.id}`}>{c.name}</Link></td>
                  <td className="px-3 py-2 text-slate-600">{c.mc_number ?? "—"}</td>
                  <td className="px-3 py-2 text-slate-600">{[c.city, c.state].filter(Boolean).join(", ") || "—"}</td>
                  <td className="px-3 py-2 text-slate-600">{c.phone ?? "—"}</td>
                  <td className="px-3 py-2">{cs && <span title={cs.issues.join("\n")}><Badge tone={EXPIRY_TONE[cs.state as keyof typeof EXPIRY_TONE]}>{INS_TEXT[cs.state as keyof typeof INS_TEXT]}</Badge></span>}</td>
                  <td className="px-3 py-2 text-slate-600">{cs?.trucks ?? 0}{cs?.duplicateTrucks ? <span className="ml-1"><Badge tone="red">{cs.duplicateTrucks} duplicate</Badge></span> : null}</td>
                  <td className="num px-3 py-2 text-right">{c.loads?.[0]?.count ?? 0}</td>
                </tr>
              );
            })}
          </Table>
        )}
      </Card>
    </>
  );
}

export async function NewCompany({ kind }: { kind: Kind }) {
  const org = await requireOrg();
  const team = await teamOptions(org.orgId);
  return (
    <>
      <PageHeader title={`New ${kind}`} />
      <div className="max-w-3xl"><CompanyForm defaultType={kind} team={team} /></div>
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
  const [fin, team, comp] = await Promise.all([
    financialsFor(loads.map((l) => l.id)),
    teamOptions(org.orgId),
    kind === "carrier" ? carrierCompliance(id) : Promise.resolve(null),
  ]);
  let rev = 0, net = 0;
  for (const l of loads) if (l.status !== "cancelled") { rev += fin.get(l.id)?.revenue_cents ?? 0; net += fin.get(l.id)?.net_profit_cents ?? 0; }
  const ar = (openInv ?? []) as { id: string; number: string; due_on: string; balance_cents: number; days_past_due: number }[];
  const arTotal = ar.reduce((s, i) => s + Number(i.balance_cents), 0);
  const arPastDue = ar.filter((i) => Number(i.days_past_due) > 0).reduce((s, i) => s + Number(i.balance_cents), 0);
  const owed = ((bills ?? []) as { amount_cents: number }[]).reduce((s, b) => s + Number(b.amount_cents), 0);
  const reqSet = new Set((reqs ?? []).map((r) => r.doc_type));
  if (comp) for (const p of comp.policies) p.verified_by_name = team.find((m) => m.id === p.verified_by)?.name ?? null;
  const warnings = snapshot ? snapshotWarnings(snapshot) : [];

  return (
    <>
      <PageHeader title={c.name} subtitle={<>{c.mc_number ? `MC ${c.mc_number}` : "No MC on file"}{c.dot_number ? ` · DOT ${c.dot_number}` : ""}</>}
        actions={<LinkButton variant="secondary" href={PATH[kind]}>All {TITLE[kind].toLowerCase()}</LinkButton>} />
      <ErrorNote message={error} />
      {kind === "customer" && (
        <div className="mb-4 flex flex-wrap gap-2 text-sm">
          <Badge tone={RELATIONSHIP_TONE[c.relationship_status ?? "active"] ?? "slate"}>{RELATIONSHIP_LABEL[c.relationship_status ?? "active"]}</Badge>
          {c.category && <Badge>{CATEGORY_LABEL[c.category]}</Badge>}
          {c.lead_source && <Badge tone="blue">From: {LEAD_SOURCE_LABEL[c.lead_source]}</Badge>}
          <Badge>Pays in {c.payment_terms_days != null ? `${c.payment_terms_days} days` : "default terms"}</Badge>
          {c.account_owner_id && <Badge tone="violet">Owner: {team.find((p) => p.id === c.account_owner_id)?.name ?? "—"}</Badge>}
        </div>
      )}
      {comp && comp.status.issues.length > 0 && (
        <div className={`mb-4 rounded-lg px-4 py-3 text-sm ${comp.status.state === "expired" || comp.status.state === "none" ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900"}`}>
          {comp.status.issues.map((i) => <div key={i}>⚠ {i}</div>)}
        </div>
      )}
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
          {comp && <InsuranceCard companyId={id} policies={comp.policies} docs={comp.docs} editable={can.editCompanies(org.role)} canDelete={can.editCompanies(org.role)} />}
          {comp && <TrucksCard carrierId={id} trucks={comp.trucks} docs={comp.docs} editable={can.editCompanies(org.role)} canDelete={can.admin(org.role)} />}
          <CompanyForm company={c} defaultType={kind} editable={can.editCompanies(org.role)} team={team} />
        </div>

        <div className="space-y-4">
          {comp && <CarrierFilesCard companyId={id} docs={comp.docs} policies={comp.policies} trucks={comp.trucks} editable={can.editCompanies(org.role)} canDelete={can.admin(org.role)} />}
          {kind === "carrier" && (
            <Card title="FMCSA check (authority / license)">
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

async function carrierCompliance(id: string) {
  const supabase = await createClient();
  const [{ data: pol }, { data: trk }, { data: docRows }] = await Promise.all([
    supabase.from("carrier_insurance").select("*").eq("company_id", id).order("expires_on", { ascending: false }),
    supabase.from("trucks").select("*").eq("carrier_id", id).order("active", { ascending: false }).order("unit_number"),
    supabase.from("carrier_documents").select("id, type, file_name, uploaded_at, storage_path, insurance_id, truck_id").eq("company_id", id).order("uploaded_at", { ascending: false }),
  ]);
  const trucksRaw = (trk ?? []) as Omit<Truck, "duplicates">[];
  const signedP = docRows?.length
    ? supabase.storage.from("documents").createSignedUrls(docRows.map((d) => d.storage_path), 600)
    : Promise.resolve({ data: [] as { path: string | null; signedUrl: string }[] });
  const { data: dupes } = trucksRaw.length
    ? await supabase.from("truck_duplicates").select("truck_id, match_on, other_carrier_id").in("truck_id", trucksRaw.map((t) => t.id))
    : { data: [] as { truck_id: string; match_on: string; other_carrier_id: string }[] };
  const otherIds = [...new Set((dupes ?? []).map((d) => d.other_carrier_id).filter((x) => x !== id))];
  const { data: others } = otherIds.length ? await supabase.from("companies").select("id, name").in("id", otherIds) : { data: [] as { id: string; name: string }[] };
  const trucks: Truck[] = trucksRaw.map((t) => ({
    ...t,
    duplicates: (dupes ?? []).filter((d) => d.truck_id === t.id).map((d) => ({
      match_on: d.match_on, same_carrier: d.other_carrier_id === id, carrier_name: others?.find((o) => o.id === d.other_carrier_id)?.name ?? "another carrier",
    })),
  }));
  const signed = new Map<string, string>();
  const { data: urls } = await signedP;
  urls?.forEach((u) => u.path && u.signedUrl && signed.set(u.path, u.signedUrl));
  const docs: CarrierDoc[] = (docRows ?? []).map(({ storage_path, ...d }) => ({ ...d, url: signed.get(storage_path) ?? null }));
  const policies = ((pol ?? []) as (Omit<Policy, "verified_by_name"> & { verified_by: string | null })[]).map((p) => ({
    ...p, limit_cents: p.limit_cents == null ? null : Number(p.limit_cents), verified_by_name: null as string | null,
  }));
  const status = complianceStatus(policies, trucks);
  return { policies, trucks, docs, status };
}
