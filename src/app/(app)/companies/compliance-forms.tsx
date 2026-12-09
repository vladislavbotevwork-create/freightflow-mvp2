"use client";
import { useActionState, useState } from "react";
import { Badge, Button, Card, ErrorNote, Field, Input, Select, Textarea } from "@/components/ui";
import {
  CARRIER_DOC_LABEL, CARRIER_DOC_TYPES, COVERAGES, COVERAGE_LABEL, EQUIPMENT, EXPIRY_TONE, TRUCK_KINDS, TRUCK_KIND_LABEL, US_STATES,
  expiryState, expiryText, formatDate, formatDateTime,
} from "@/lib/labels";
import { formatCents } from "@/lib/money";
import {
  deleteCarrierDocument, deleteInsurance, deleteTruck, saveInsurance, saveTruck, setTruckActive, uploadCarrierDocument, verifyInsurance,
} from "./compliance-actions";

export type Policy = {
  id: string; coverage: string; insurer_name: string; policy_number: string | null; limit_cents: number | null;
  effective_on: string | null; expires_on: string; agent_name: string | null; agent_phone: string | null; agent_email: string | null;
  verified_at: string | null; verified_by_name: string | null; verification_note: string | null;
};
export type Truck = {
  id: string; unit_number: string | null; kind: string; equipment: string | null; vin: string | null; plate: string | null; plate_state: string | null;
  year: number | null; make: string | null; insurer_name: string | null; policy_number: string | null; insurance_expires_on: string | null;
  active: boolean; notes: string | null; duplicates: { match_on: string; carrier_name: string; same_carrier: boolean }[];
};
export type CarrierDoc = { id: string; type: string; file_name: string; uploaded_at: string; url: string | null; insurance_id: string | null; truck_id: string | null };

const truckLabel = (t: Pick<Truck, "unit_number" | "plate" | "vin">) => t.unit_number ? `Unit ${t.unit_number}` : t.plate ? `Plate ${t.plate}` : `VIN …${(t.vin ?? "").slice(-6)}`;

function ExpiryBadge({ date }: { date: string | null }) {
  return <Badge tone={EXPIRY_TONE[expiryState(date).state]}>{expiryText(date)}</Badge>;
}

const confirmThen = (msg: string, fn: () => void) => { if (window.confirm(msg)) fn(); };

// ---------------------------------------------------------------------------
// Insurance
// ---------------------------------------------------------------------------
export function InsuranceCard({ companyId, policies, docs, editable, canDelete }: { companyId: string; policies: Policy[]; docs: CarrierDoc[]; editable: boolean; canDelete: boolean }) {
  const [editing, setEditing] = useState<string | "new" | null>(null);
  return (
    <Card title="Insurance" actions={editable && editing === null && <Button variant="ghost" onClick={() => setEditing("new")}>Add policy</Button>}>
      {policies.length === 0 && editing !== "new" && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">No insurance on file. Add the carrier&apos;s auto liability and cargo policies from their certificate of insurance (COI).</p>
      )}
      <ul className="space-y-3">
        {policies.map((p) => editing === p.id
          ? <li key={p.id}><InsuranceForm companyId={companyId} policy={p} onDone={() => setEditing(null)} /></li>
          : (
            <li key={p.id} className="rounded-md bg-slate-50 p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-medium">{COVERAGE_LABEL[p.coverage] ?? p.coverage} · {p.insurer_name}</div>
                <ExpiryBadge date={p.expires_on} />
              </div>
              <div className="mt-1 text-slate-600">
                {[p.policy_number && `Policy ${p.policy_number}`, p.limit_cents != null && `Limit ${formatCents(p.limit_cents)}`, p.effective_on && `From ${formatDate(p.effective_on)}`, `To ${formatDate(p.expires_on)}`].filter(Boolean).join(" · ")}
              </div>
              {(p.agent_name || p.agent_phone || p.agent_email) && (
                <div className="text-slate-600">Agent: {[p.agent_name, p.agent_phone, p.agent_email].filter(Boolean).join(" · ")}</div>
              )}
              <div className="mt-1">
                {p.verified_at
                  ? <span className="text-emerald-700">✓ Confirmed {formatDateTime(p.verified_at)}{p.verified_by_name ? ` by ${p.verified_by_name}` : ""}{p.verification_note ? ` — ${p.verification_note}` : ""}</span>
                  : <span className="text-amber-800">Not confirmed yet</span>}
              </div>
              <PolicyFiles docs={docs.filter((d) => d.insurance_id === p.id)} />
              {editable && (
                <div className="mt-2 flex flex-wrap gap-3 text-xs">
                  <button className="text-brand-700 hover:underline" onClick={() => setEditing(p.id)}>Edit / upload COI</button>
                  {canDelete && <button className="text-red-700 hover:underline" onClick={() => confirmThen("Delete this policy?", () => deleteInsurance(companyId, p.id))}>Delete</button>}
                </div>
              )}
              {editable && <VerifyForm companyId={companyId} policyId={p.id} verified={!!p.verified_at} />}
            </li>
          ))}
        {editing === "new" && <li><InsuranceForm companyId={companyId} onDone={() => setEditing(null)} /></li>}
      </ul>
    </Card>
  );
}

function PolicyFiles({ docs }: { docs: CarrierDoc[] }) {
  if (!docs.length) return null;
  return (
    <div className="mt-1 text-xs">
      {docs.map((d) => d.url
        ? <a key={d.id} href={d.url} target="_blank" rel="noreferrer" className="mr-3 text-brand-700 hover:underline">📄 {d.file_name}</a>
        : <span key={d.id} className="mr-3 text-slate-500">📄 {d.file_name}</span>)}
    </div>
  );
}

function VerifyForm({ companyId, policyId, verified }: { companyId: string; policyId: string; verified: boolean }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(verifyInsurance.bind(null, companyId, policyId), undefined);
  if (!open) return <button className="mt-1 text-xs text-emerald-700 hover:underline" onClick={() => setOpen(true)}>{verified ? "Confirm again" : "Mark as confirmed"}</button>;
  return (
    <form action={action} className="mt-2 flex flex-wrap items-center gap-2">
      <Input name="verification_note" placeholder="How? e.g. called agent Jane at Progressive" className="min-w-0 flex-1" />
      <Button variant="secondary" disabled={pending}>Confirm</Button>
      <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
      <ErrorNote message={state?.error} />
    </form>
  );
}

function InsuranceForm({ companyId, policy, onDone }: { companyId: string; policy?: Policy; onDone: () => void }) {
  const [state, action, pending] = useActionState(async (prev: Awaited<ReturnType<typeof saveInsurance>>, fd: FormData) => {
    const r = await saveInsurance(companyId, policy?.id ?? null, prev, fd);
    if (r?.ok) onDone();
    return r;
  }, undefined);
  return (
    <form action={action} className="grid gap-2 rounded-md p-3 ring-1 ring-brand-100 sm:grid-cols-2">
      <Field label="Coverage">
        <Select name="coverage" defaultValue={policy?.coverage ?? "auto_liability"}>{COVERAGES.map((c) => <option key={c} value={c}>{COVERAGE_LABEL[c]}</option>)}</Select>
      </Field>
      <Field label="Insurance company"><Input name="insurer_name" required defaultValue={policy?.insurer_name ?? ""} placeholder="Progressive" /></Field>
      <Field label="Policy #"><Input name="policy_number" defaultValue={policy?.policy_number ?? ""} /></Field>
      <Field label="Limit (USD)"><Input name="limit" inputMode="decimal" placeholder="1,000,000" defaultValue={policy?.limit_cents != null ? (policy.limit_cents / 100).toFixed(0) : ""} /></Field>
      <Field label="Effective"><Input type="date" name="effective_on" defaultValue={policy?.effective_on ?? ""} /></Field>
      <Field label="Expires"><Input type="date" name="expires_on" required defaultValue={policy?.expires_on ?? ""} /></Field>
      <Field label="Agent name"><Input name="agent_name" defaultValue={policy?.agent_name ?? ""} /></Field>
      <Field label="Agent phone"><Input name="agent_phone" type="tel" defaultValue={policy?.agent_phone ?? ""} /></Field>
      <Field label="Agent email" className="sm:col-span-2"><Input name="agent_email" type="email" defaultValue={policy?.agent_email ?? ""} /></Field>
      <Field label="Certificate of insurance (optional)" className="sm:col-span-2" hint="PDF or photo, up to 25 MB."><Input type="file" name="file" accept="application/pdf,image/*" /></Field>
      <div className="flex gap-2 sm:col-span-2">
        <Button disabled={pending}>{pending ? "Saving…" : "Save policy"}</Button>
        <Button type="button" variant="ghost" onClick={onDone}>Cancel</Button>
      </div>
      <div className="sm:col-span-2"><ErrorNote message={state?.error} /></div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Trucks
// ---------------------------------------------------------------------------
export function TrucksCard({ carrierId, trucks, docs, editable, canDelete }: { carrierId: string; trucks: Truck[]; docs: CarrierDoc[]; editable: boolean; canDelete: boolean }) {
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const active = trucks.filter((t) => t.active);
  const done = (msg?: string) => { setEditing(null); setNote(msg ?? null); };
  return (
    <Card title={`Trucks & trailers (${active.length})`} actions={editable && editing === null && <Button variant="ghost" onClick={() => { setNote(null); setEditing("new"); }}>Add truck</Button>}>
      {note && <p className={`mb-3 rounded-md px-3 py-2 text-sm ${note.startsWith("Saved, but") ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-800"}`}>{note}</p>}
      {trucks.length === 0 && editing !== "new" && <p className="text-sm text-slate-500">No trucks yet. Add each truck the carrier runs for you, with its own insurance and expiry date.</p>}
      <ul className="space-y-3">
        {editing === "new" && <li><TruckForm carrierId={carrierId} onDone={done} /></li>}
        {trucks.map((t) => editing === t.id
          ? <li key={t.id}><TruckForm carrierId={carrierId} truck={t} onDone={done} /></li>
          : (
            <li key={t.id} className={`rounded-md p-3 text-sm ${t.active ? "bg-slate-50" : "bg-slate-50 opacity-60"}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-medium">{truckLabel(t)} · {TRUCK_KIND_LABEL[t.kind] ?? t.kind}{t.equipment ? ` · ${t.equipment}` : ""}{!t.active && " · inactive"}</div>
                <ExpiryBadge date={t.insurance_expires_on} />
              </div>
              <div className="mt-1 text-slate-600">
                {[t.vin && `VIN ${t.vin}`, t.plate && `Plate ${t.plate}${t.plate_state ? ` (${t.plate_state})` : ""}`, [t.year, t.make].filter(Boolean).join(" ")].filter(Boolean).join(" · ") || "—"}
              </div>
              <div className="text-slate-600">Insurance: {[t.insurer_name, t.policy_number && `policy ${t.policy_number}`].filter(Boolean).join(", ") || "not entered"}</div>
              {t.notes && <div className="text-slate-500">{t.notes}</div>}
              {t.duplicates.length > 0 && (
                <div className="mt-2 rounded-md bg-red-50 px-2 py-1 text-red-800">
                  {t.duplicates.map((d, i) => <div key={i}>⚠ Same {d.match_on === "vin" ? "VIN" : "plate"} is also on {d.same_carrier ? "another truck of this carrier" : d.carrier_name}</div>)}
                </div>
              )}
              <PolicyFiles docs={docs.filter((d) => d.truck_id === t.id)} />
              {editable && (
                <div className="mt-2 flex flex-wrap gap-3 text-xs">
                  <button className="text-brand-700 hover:underline" onClick={() => { setNote(null); setEditing(t.id); }}>Edit / upload</button>
                  <button className="text-slate-600 hover:underline" onClick={() => setTruckActive(carrierId, t.id, !t.active)}>{t.active ? "Mark inactive" : "Mark active"}</button>
                  {canDelete && <button className="text-red-700 hover:underline" onClick={() => confirmThen("Delete this truck?", () => deleteTruck(carrierId, t.id))}>Delete</button>}
                </div>
              )}
            </li>
          ))}
      </ul>
    </Card>
  );
}

function TruckForm({ carrierId, truck, onDone }: { carrierId: string; truck?: Truck; onDone: (msg?: string) => void }) {
  const [state, action, pending] = useActionState(async (prev: Awaited<ReturnType<typeof saveTruck>>, fd: FormData) => {
    const r = await saveTruck(carrierId, truck?.id ?? null, prev, fd);
    if (r?.ok) onDone(r.message);
    return r;
  }, undefined);
  return (
    <form action={action} className="grid gap-2 rounded-md p-3 ring-1 ring-brand-100 sm:grid-cols-3">
      <Field label="Unit #"><Input name="unit_number" defaultValue={truck?.unit_number ?? ""} /></Field>
      <Field label="Type"><Select name="kind" defaultValue={truck?.kind ?? "tractor"}>{TRUCK_KINDS.map((k) => <option key={k} value={k}>{TRUCK_KIND_LABEL[k]}</option>)}</Select></Field>
      <Field label="Equipment"><Select name="equipment" defaultValue={truck?.equipment ?? ""}><option value="">—</option>{EQUIPMENT.map((e) => <option key={e}>{e}</option>)}</Select></Field>
      <Field label="VIN" className="sm:col-span-2"><Input name="vin" defaultValue={truck?.vin ?? ""} maxLength={20} /></Field>
      <Field label="Year"><Input name="year" inputMode="numeric" defaultValue={truck?.year ?? ""} /></Field>
      <Field label="Plate"><Input name="plate" defaultValue={truck?.plate ?? ""} /></Field>
      <Field label="Plate state"><Select name="plate_state" defaultValue={truck?.plate_state ?? ""}><option value="">—</option>{US_STATES.map((s) => <option key={s}>{s}</option>)}</Select></Field>
      <Field label="Make"><Input name="make" defaultValue={truck?.make ?? ""} placeholder="Freightliner" /></Field>
      <Field label="Insurance company"><Input name="insurer_name" defaultValue={truck?.insurer_name ?? ""} /></Field>
      <Field label="Policy #"><Input name="policy_number" defaultValue={truck?.policy_number ?? ""} /></Field>
      <Field label="Insurance expires"><Input type="date" name="insurance_expires_on" defaultValue={truck?.insurance_expires_on ?? ""} /></Field>
      <Field label="Notes" className="sm:col-span-3"><Textarea name="notes" rows={2} defaultValue={truck?.notes ?? ""} /></Field>
      <Field label="Insurance card / registration (optional)" className="sm:col-span-3"><Input type="file" name="file" accept="application/pdf,image/*" /></Field>
      <div className="flex gap-2 sm:col-span-3">
        <Button disabled={pending}>{pending ? "Saving…" : "Save truck"}</Button>
        <Button type="button" variant="ghost" onClick={() => onDone()}>Cancel</Button>
      </div>
      <div className="sm:col-span-3"><ErrorNote message={state?.error} /></div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Carrier files
// ---------------------------------------------------------------------------
export function CarrierFilesCard({ companyId, docs, policies, trucks, editable, canDelete }: { companyId: string; docs: CarrierDoc[]; policies: Policy[]; trucks: Truck[]; editable: boolean; canDelete: boolean }) {
  const [state, action, pending] = useActionState(uploadCarrierDocument.bind(null, companyId), undefined);
  const has = (t: string) => docs.some((d) => d.type === t);
  return (
    <Card title="Carrier files">
      <div className="mb-3 flex flex-wrap gap-1">
        {(["coi", "w9", "carrier_agreement"] as const).map((t) => <Badge key={t} tone={has(t) ? "green" : "amber"}>{has(t) ? "✓" : "Missing"} {CARRIER_DOC_LABEL[t]}</Badge>)}
      </div>
      <ul className="divide-y divide-slate-100 text-sm">
        {docs.map((d) => (
          <li key={d.id} className="flex items-center justify-between gap-2 py-2">
            <div className="min-w-0">
              <div className="font-medium">{CARRIER_DOC_LABEL[d.type] ?? d.type}</div>
              {d.url ? <a href={d.url} target="_blank" rel="noreferrer" className="block truncate text-xs text-brand-700 hover:underline">{d.file_name}</a> : <span className="block truncate text-xs text-slate-500">{d.file_name}</span>}
              <span className="text-xs text-slate-400">{formatDate(d.uploaded_at)}</span>
            </div>
            {canDelete && <button className="shrink-0 text-xs text-red-700 hover:underline" onClick={() => confirmThen("Delete this file?", () => deleteCarrierDocument(companyId, d.id))}>Delete</button>}
          </li>
        ))}
        {docs.length === 0 && <li className="py-2 text-slate-500">No files yet.</li>}
      </ul>
      {editable && (
        <form action={action} className="mt-3 space-y-2 border-t border-slate-100 pt-3">
          <Select name="type" defaultValue="coi" aria-label="File type">{CARRIER_DOC_TYPES.map((t) => <option key={t} value={t}>{CARRIER_DOC_LABEL[t]}</option>)}</Select>
          {policies.length > 0 && (
            <Select name="insurance_id" defaultValue="" aria-label="Policy">
              <option value="">Not tied to a policy</option>
              {policies.map((p) => <option key={p.id} value={p.id}>{COVERAGE_LABEL[p.coverage]} · {p.insurer_name}</option>)}
            </Select>
          )}
          {trucks.length > 0 && (
            <Select name="truck_id" defaultValue="" aria-label="Truck">
              <option value="">Not tied to a truck</option>
              {trucks.map((t) => <option key={t.id} value={t.id}>{truckLabel(t)}</option>)}
            </Select>
          )}
          <Input type="file" name="file" accept="application/pdf,image/*" required aria-label="File" />
          <ErrorNote message={state?.error} />
          {state?.message && <p className="text-sm text-emerald-700">{state.message}</p>}
          <Button variant="secondary" className="w-full" disabled={pending}>{pending ? "Uploading…" : "Upload"}</Button>
        </form>
      )}
    </Card>
  );
}
