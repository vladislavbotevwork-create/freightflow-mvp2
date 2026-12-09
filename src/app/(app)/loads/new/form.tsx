"use client";
import { useActionState } from "react";
import { createLoad } from "../actions";
import { Button, Card, ErrorNote, Field, Input, Select } from "@/components/ui";
import { EQUIPMENT, US_STATES } from "@/lib/labels";

type Co = { id: string; name: string; mc_number?: string | null };

type Person = { id: string; name: string };

export function NewLoadForm({ customers, carriers, team, me }: { customers: Co[]; carriers: Co[]; team: Person[]; me: string }) {
  const pick = (name: string) => (
    <Select name={name} defaultValue={me}><option value="">—</option>{team.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
  );
  const [state, action, pending] = useActionState(createLoad, undefined);
  const stateSelect = (name: string) => (
    <Select name={name} required defaultValue=""><option value="" disabled>State</option>{US_STATES.map((s) => <option key={s}>{s}</option>)}</Select>
  );
  return (
    <form action={action} className="grid gap-4 lg:grid-cols-2">
      <Card title="Customer & carrier">
        <div className="space-y-3">
          <Field label="Customer">
            <Select name="customer_id" defaultValue=""><option value="">— New customer —</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          </Field>
          <Field label="…or new customer name"><Input name="new_customer" placeholder="Acme Foods Inc." /></Field>
          <Field label="Carrier (optional for quotes)">
            <Select name="carrier_id" defaultValue=""><option value="">— None yet / new carrier —</option>{carriers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.mc_number ? ` · MC ${c.mc_number}` : ""}</option>)}</Select>
          </Field>
          <Field label="…or new carrier name"><Input name="new_carrier" placeholder="Fast Lane Trucking LLC" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Equipment"><Select name="equipment" defaultValue="Dry van">{EQUIPMENT.map((e) => <option key={e}>{e}</option>)}</Select></Field>
            <Field label="Customer ref / PO"><Input name="customer_ref" /></Field>
          </div>
          <Field label="Commodity"><Input name="commodity" placeholder="Packaged food" /></Field>
        </div>
      </Card>
      <div className="space-y-4">
        <Card title="Route">
          <div className="space-y-3">
            <div className="grid grid-cols-[1fr_6rem] gap-3">
              <Field label="Pickup city"><Input name="pickup_city" required /></Field>
              <Field label="State">{stateSelect("pickup_state")}</Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Pickup appointment"><Input name="pickup_at" type="datetime-local" /></Field>
              <Field label="Pickup #"><Input name="pickup_ref" /></Field>
            </div>
            <div className="grid grid-cols-[1fr_6rem] gap-3">
              <Field label="Delivery city"><Input name="delivery_city" required /></Field>
              <Field label="State">{stateSelect("delivery_state")}</Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Delivery appointment"><Input name="delivery_at" type="datetime-local" /></Field>
              <Field label="Delivery #"><Input name="delivery_ref" /></Field>
            </div>
            <p className="text-xs text-slate-500">Going through a warehouse or cross-dock? Add it as a stop on the next screen.</p>
          </div>
        </Card>
        <Card title="People">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Main dispatcher">{pick("main_dispatcher_id")}</Field>
            <Field label="Sold to customer by">{pick("rep_user_id")}</Field>
            <Field label="Truck booked by">{pick("carrier_booked_by_id")}</Field>
          </div>
          {team.length > 1 && (
            <div className="mt-3">
              <div className="mb-1 text-sm font-medium text-slate-700">Also responsible</div>
              <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
                {team.filter((p) => p.id !== me).map((p) => <label key={p.id} className="flex items-center gap-2"><input type="checkbox" name="dispatchers" value={p.id} /> {p.name}</label>)}
              </div>
            </div>
          )}
        </Card>
        <Card title="Rates (line haul)">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Customer pays you" hint="Add fuel and accessorials on the load page."><Input name="customer_rate" inputMode="decimal" placeholder="3,600.00" /></Field>
            <Field label="You pay carrier"><Input name="carrier_rate" inputMode="decimal" placeholder="3,150.00" /></Field>
          </div>
        </Card>
        <ErrorNote message={state?.error} />
        <Button className="w-full" disabled={pending}>{pending ? "Creating…" : "Create load"}</Button>
      </div>
    </form>
  );
}
