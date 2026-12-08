"use client";
import { useActionState } from "react";
import { createLoad } from "../actions";
import { Button, Card, ErrorNote, Field, Input, Select } from "@/components/ui";
import { EQUIPMENT, US_STATES } from "@/lib/labels";

type Co = { id: string; name: string; mc_number?: string | null };

export function NewLoadForm({ customers, carriers }: { customers: Co[]; carriers: Co[] }) {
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
            <Field label="Pickup appointment"><Input name="pickup_at" type="datetime-local" /></Field>
            <div className="grid grid-cols-[1fr_6rem] gap-3">
              <Field label="Delivery city"><Input name="delivery_city" required /></Field>
              <Field label="State">{stateSelect("delivery_state")}</Field>
            </div>
            <Field label="Delivery appointment"><Input name="delivery_at" type="datetime-local" /></Field>
          </div>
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
