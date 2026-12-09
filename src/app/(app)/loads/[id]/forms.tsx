"use client";
import { useActionState, useState } from "react";
import { deleteStop, saveCarrierBill, saveStop, setStatus, updateLoadDetails, updateLoadPeople } from "../actions";
import { Button, Card, ErrorNote, Field, Input, Select, Textarea } from "@/components/ui";
import { EQUIPMENT, MANUAL_STATUSES, STATUS_LABEL, STOP_REF_LABEL, STOP_TYPES, STOP_TYPE_LABEL, US_STATES, WAREHOUSE_SERVICES, WAREHOUSE_SERVICE_LABEL, formatDateTime, type LoadStatus, type StopType } from "@/lib/labels";
import { formatCents } from "@/lib/money";
import type { LoadRow, StopRow } from "@/lib/queries";

const toLocal = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export function StatusForm({ loadId, status }: { loadId: string; status: LoadStatus }) {
  if (status === "invoiced" || status === "paid") return null;
  return (
    <form action={setStatus.bind(null, loadId)} className="flex gap-2">
      <Select name="status" defaultValue={status} aria-label="Status" className="w-40">
        {MANUAL_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
      </Select>
      <Button>Update status</Button>
    </form>
  );
}

type Co = { id: string; name: string; mc_number?: string | null };

type TruckOpt = { id: string; label: string; expired: boolean };

export function DetailsForm({ loadId, load, customers, carriers, trucks, editable }: { loadId: string; load: LoadRow; customers: Co[]; carriers: Co[]; trucks: TruckOpt[]; editable: boolean }) {
  const [state, action, pending] = useActionState(updateLoadDetails.bind(null, loadId), undefined);
  return (
    <Card title="Details">
      <form action={action}>
        <fieldset disabled={!editable} className="grid gap-3 sm:grid-cols-2">
          <Field label="Customer">
            <Select name="customer_id" defaultValue={load.customer_id ?? ""}><option value="">—</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          </Field>
          <Field label="Carrier">
            <Select name="carrier_id" defaultValue={load.carrier_id ?? ""}><option value="">—</option>{carriers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.mc_number ? ` · MC ${c.mc_number}` : ""}</option>)}</Select>
          </Field>
          <Field label="Truck" hint={load.carrier_id ? (trucks.length ? "Trucks on file for this carrier." : "Add trucks on the carrier profile.") : "Pick a carrier first."}>
            <Select name="truck_id" defaultValue={load.truck_id ?? ""}><option value="">—</option>{trucks.map((t) => <option key={t.id} value={t.id}>{t.label}{t.expired ? " (insurance expired)" : ""}</option>)}</Select>
          </Field>
          <Field label="Equipment"><Select name="equipment" defaultValue={load.equipment ?? ""}><option value="">—</option>{EQUIPMENT.map((e) => <option key={e}>{e}</option>)}</Select></Field>
          <Field label="Commodity"><Input name="commodity" defaultValue={load.commodity ?? ""} /></Field>
          <Field label="Weight (lbs)"><Input name="weight_lbs" inputMode="numeric" defaultValue={load.weight_lbs ?? ""} /></Field>
          <Field label="Customer ref"><Input name="customer_ref" defaultValue={load.customer_ref ?? ""} /></Field>
          <Field label="PO #"><Input name="po_number" defaultValue={load.po_number ?? ""} /></Field>
          <Field label="BOL #"><Input name="bol_number" defaultValue={load.bol_number ?? ""} /></Field>
          <Field label="PRO #"><Input name="pro_number" defaultValue={load.pro_number ?? ""} /></Field>
          <Field label="Internal notes" className="sm:col-span-2"><Textarea name="notes" defaultValue={load.notes ?? ""} /></Field>
          {editable && (
            <div className="flex items-center gap-3 sm:col-span-2">
              <Button disabled={pending}>Save details</Button>
              {state?.message && <span className="text-sm text-emerald-700">{state.message}</span>}
              <ErrorNote message={state?.error} />
            </div>
          )}
        </fieldset>
      </form>
    </Card>
  );
}

export function StopsCard({ loadId, stops, editable }: { loadId: string; stops: StopRow[]; editable: boolean }) {
  const [editing, setEditing] = useState<string | "new" | null>(null);
  return (
    <Card title="Stops" actions={editable && <Button variant="ghost" onClick={() => setEditing("new")}>Add stop or warehouse</Button>}>
      <ol className="space-y-3">
        {stops.map((s) => editing === s.id
          ? <StopForm key={s.id} loadId={loadId} stop={s} onDone={() => setEditing(null)} />
          : (
            <li key={s.id} className={`flex items-start justify-between gap-3 rounded-md p-3 text-sm ${s.type === "warehouse" ? "bg-violet-50" : "bg-slate-50"}`}>
              <div>
                <div className="font-medium">{STOP_TYPE_LABEL[s.type]} · {s.city}, {s.state} {s.zip ?? ""}{s.reference_number && <span className="ml-2 font-normal text-slate-600">{STOP_REF_LABEL[s.type]} {s.reference_number}</span>}</div>
                {(s.facility || s.address) && <div className="text-slate-600">{[s.facility, s.address, s.contact_phone].filter(Boolean).join(", ")}</div>}
                {s.type === "warehouse" && (s.warehouse_service || s.pallets != null || s.storage_days != null) && (
                  <div className="text-violet-800">{[s.warehouse_service && WAREHOUSE_SERVICE_LABEL[s.warehouse_service], s.pallets != null && `${s.pallets} pallets`, s.storage_days != null && `${s.storage_days} day${s.storage_days === 1 ? "" : "s"} storage`].filter(Boolean).join(" · ")}</div>
                )}
                {s.notes && <div className="text-slate-500">{s.notes}</div>}
                <div className="text-slate-500">Appointment: {formatDateTime(s.window_start)}{s.window_end ? ` – ${formatDateTime(s.window_end)}` : ""}</div>
                {s.actual_at && <div className="text-emerald-700">Actual: {formatDateTime(s.actual_at)}</div>}
              </div>
              {editable && <div className="flex gap-2 text-xs">
                <button className="text-brand-700 hover:underline" onClick={() => setEditing(s.id)}>Edit</button>
                {stops.length > 2 && <button className="text-red-700 hover:underline" onClick={() => deleteStop(loadId, s.id)}>Remove</button>}
              </div>}
            </li>
          ))}
        {editing === "new" && <StopForm loadId={loadId} onDone={() => setEditing(null)} />}
      </ol>
    </Card>
  );
}

function StopForm({ loadId, stop, onDone }: { loadId: string; stop?: StopRow; onDone: () => void }) {
  const [state, action, pending] = useActionState(async (prev: Awaited<ReturnType<typeof saveStop>>, fd: FormData) => {
    const r = await saveStop(loadId, prev, fd);
    if (r?.ok) onDone();
    return r;
  }, undefined);
  const [type, setType] = useState<StopType>(stop?.type ?? "delivery");
  return (
    <form action={action} className="grid gap-2 rounded-md p-3 ring-1 ring-brand-100 sm:grid-cols-4">
      {stop && <input type="hidden" name="id" value={stop.id} />}
      <Field label="Type"><Select name="type" value={type} onChange={(e) => setType(e.target.value as StopType)}>{STOP_TYPES.map((t) => <option key={t} value={t}>{STOP_TYPE_LABEL[t]}</option>)}</Select></Field>
      <Field label="Facility" className="sm:col-span-2"><Input name="facility" defaultValue={stop?.facility ?? ""} placeholder={type === "warehouse" ? "Warehouse name" : ""} /></Field>
      <Field label={STOP_REF_LABEL[type]}><Input name="reference_number" defaultValue={stop?.reference_number ?? ""} /></Field>
      <Field label="Address" className="sm:col-span-2"><Input name="address" defaultValue={stop?.address ?? ""} /></Field>
      <Field label="City"><Input name="city" required defaultValue={stop?.city ?? ""} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="State"><Select name="state" required defaultValue={stop?.state ?? ""}><option value="" disabled>—</option>{US_STATES.map((s) => <option key={s}>{s}</option>)}</Select></Field>
        <Field label="ZIP"><Input name="zip" defaultValue={stop?.zip ?? ""} /></Field>
      </div>
      <Field label="Appointment from"><Input type="datetime-local" name="window_start" defaultValue={toLocal(stop?.window_start ?? null)} /></Field>
      <Field label="Appointment to"><Input type="datetime-local" name="window_end" defaultValue={toLocal(stop?.window_end ?? null)} /></Field>
      <Field label="Actual arrival"><Input type="datetime-local" name="actual_at" defaultValue={toLocal(stop?.actual_at ?? null)} /></Field>
      <Field label="Facility phone"><Input name="contact_phone" type="tel" defaultValue={stop?.contact_phone ?? ""} /></Field>
      {type === "warehouse" && <>
        <Field label="Service"><Select name="warehouse_service" defaultValue={stop?.warehouse_service ?? "cross_dock"}>{WAREHOUSE_SERVICES.map((w) => <option key={w} value={w}>{WAREHOUSE_SERVICE_LABEL[w]}</option>)}</Select></Field>
        <Field label="Pallets"><Input name="pallets" inputMode="numeric" defaultValue={stop?.pallets ?? ""} /></Field>
        <Field label="Storage days"><Input name="storage_days" inputMode="numeric" defaultValue={stop?.storage_days ?? ""} /></Field>
        {!stop && <>
          <Field label="Warehouse cost (you pay)" hint="Added to the load as your cost."><Input name="warehouse_cost" inputMode="decimal" placeholder="450.00" /></Field>
          <Field label="Bill customer for it" hint="Added as a customer charge."><Input name="warehouse_bill" inputMode="decimal" placeholder="600.00" /></Field>
        </>}
      </>}
      {type !== "warehouse" && <Field label="Pallets"><Input name="pallets" inputMode="numeric" defaultValue={stop?.pallets ?? ""} /></Field>}
      <Field label="Notes" className="sm:col-span-4"><Input name="notes" defaultValue={stop?.notes ?? ""} placeholder={type === "warehouse" ? "Why the load goes through the warehouse, dock hours, instructions" : "Dock hours, instructions"} /></Field>
      <div className="flex items-end gap-2">
        <Button disabled={pending}>Save</Button>
        <Button type="button" variant="ghost" onClick={onDone}>Cancel</Button>
      </div>
      <div className="sm:col-span-4"><ErrorNote message={state?.error} /></div>
    </form>
  );
}

type Bill = { amount_cents: number; received_on: string; due_on: string | null; quick_pay: boolean; paid_on: string | null; reference: string | null; approved: boolean } | null;

export function CarrierBillForm({ loadId, carrierId, carrierCostCents, bill, editable }: { loadId: string; carrierId: string; carrierCostCents: number; bill: Bill; editable: boolean }) {
  const [state, action, pending] = useActionState(saveCarrierBill.bind(null, loadId), undefined);
  const today = new Date().toISOString().slice(0, 10);
  const mismatch = bill && Number(bill.amount_cents) !== carrierCostCents;
  return (
    <Card title="Carrier bill">
      {bill?.paid_on && <p className="mb-2 text-sm text-emerald-700">Paid on {bill.paid_on}.</p>}
      {mismatch && <p className="mb-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">Bill {formatCents(Number(bill!.amount_cents))} doesn&apos;t match carrier cost on the load ({formatCents(carrierCostCents)}). Check before paying.</p>}
      <form action={action}>
        <fieldset disabled={!editable} className="grid grid-cols-2 gap-2">
          <input type="hidden" name="carrier_id" value={carrierId} />
          <Field label="Amount"><Input name="amount" inputMode="decimal" defaultValue={((bill ? Number(bill.amount_cents) : carrierCostCents) / 100).toFixed(2)} /></Field>
          <Field label="Carrier invoice #"><Input name="reference" defaultValue={bill?.reference ?? ""} /></Field>
          <Field label="Received"><Input type="date" name="received_on" defaultValue={bill?.received_on ?? today} /></Field>
          <Field label="Due"><Input type="date" name="due_on" defaultValue={bill?.due_on ?? ""} /></Field>
          <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" name="quick_pay" defaultChecked={bill?.quick_pay} /> Quick pay requested</label>
          {editable && <div className="col-span-2 flex items-center gap-3"><Button variant="secondary" disabled={pending}>{bill ? "Update bill" : "Enter bill"}</Button>{state?.message && <span className="text-sm text-emerald-700">{state.message}</span>}</div>}
          <div className="col-span-2"><ErrorNote message={state?.error} /></div>
        </fieldset>
      </form>
    </Card>
  );
}

type Person = { id: string; name: string };

export function PeopleCard({ loadId, load, team, editable }: { loadId: string; load: LoadRow; team: Person[]; editable: boolean }) {
  const [state, action, pending] = useActionState(updateLoadPeople.bind(null, loadId), undefined);
  const current = new Set((load.dispatchers ?? []).map((d) => d.user_id));
  const [main, setMain] = useState(load.main_dispatcher_id ?? "");
  const pick = (name: string, value: string | null) => (
    <Select name={name} defaultValue={value ?? ""}><option value="">—</option>{team.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
  );
  return (
    <Card title="People on this load">
      <form action={action}>
        <fieldset disabled={!editable} className="grid gap-3 sm:grid-cols-3">
          <Field label="Main dispatcher" hint="The one person managing this move.">
            <Select name="main_dispatcher_id" value={main} onChange={(e) => setMain(e.target.value)}><option value="">—</option>{team.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
          </Field>
          <Field label="Sold to customer by" hint="Who booked the load with the customer.">{pick("rep_user_id", load.rep_user_id)}</Field>
          <Field label="Truck booked by" hint="Who booked the carrier.">{pick("carrier_booked_by_id", load.carrier_booked_by_id)}</Field>
          <div className="sm:col-span-3">
            <div className="mb-1 text-sm font-medium text-slate-700">Responsible dispatchers</div>
            <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
              {team.map((p) => (
                <label key={p.id} className="flex items-center gap-2">
                  {p.id === main
                    ? <input key="main" type="checkbox" checked disabled readOnly />
                    : <input key="other" type="checkbox" name="dispatchers" value={p.id} defaultChecked={current.has(p.id)} />}
                  {p.name}{p.id === main && <span className="text-xs text-slate-500">(main)</span>}
                </label>
              ))}
            </div>
            <p className="mt-1 text-xs text-slate-500">Everyone working on the load. The main dispatcher is always included.</p>
          </div>
          {editable && (
            <div className="flex items-center gap-3 sm:col-span-3">
              <Button variant="secondary" disabled={pending}>Save people</Button>
              {state?.message && <span className="text-sm text-emerald-700">{state.message}</span>}
              <ErrorNote message={state?.error} />
            </div>
          )}
        </fieldset>
      </form>
    </Card>
  );
}
