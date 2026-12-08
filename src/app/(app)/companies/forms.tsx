"use client";
import { useActionState } from "react";
import { addContact, checkCarrierFmcsa, saveCompany } from "./actions";
import { Button, Card, ErrorNote, Field, Input, Select, Textarea } from "@/components/ui";
import { US_STATES } from "@/lib/labels";

export interface CompanyData {
  id: string; type: "customer" | "carrier" | "both"; name: string; mc_number: string | null; dot_number: string | null;
  address: string | null; city: string | null; state: string | null; phone: string | null; email: string | null;
  payment_terms_days: number | null; notes: string | null;
}

export function CompanyForm({ company, defaultType, editable = true }: { company?: CompanyData; defaultType: "customer" | "carrier"; editable?: boolean }) {
  const [state, action, pending] = useActionState(saveCompany.bind(null, company?.id ?? null), undefined);
  const type = company?.type ?? defaultType;
  return (
    <Card title={company ? "Company details" : undefined}>
      <form action={action}>
        <fieldset disabled={!editable} className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" className="sm:col-span-2"><Input name="name" required defaultValue={company?.name} /></Field>
          <Field label="Type">
            <Select name="type" defaultValue={type}>
              <option value="customer">Customer (shipper)</option>
              <option value="carrier">Carrier</option>
              <option value="both">Both</option>
            </Select>
          </Field>
          <Field label="Payment terms (days)" hint={type === "carrier" ? "Days you have to pay them." : "Blank = your company default."}>
            <Input name="payment_terms_days" inputMode="numeric" defaultValue={company?.payment_terms_days ?? ""} />
          </Field>
          <Field label="MC number"><Input name="mc_number" inputMode="numeric" placeholder="123456" defaultValue={company?.mc_number ?? ""} /></Field>
          <Field label="DOT number"><Input name="dot_number" inputMode="numeric" defaultValue={company?.dot_number ?? ""} /></Field>
          <Field label="Address" className="sm:col-span-2"><Input name="address" defaultValue={company?.address ?? ""} /></Field>
          <Field label="City"><Input name="city" defaultValue={company?.city ?? ""} /></Field>
          <Field label="State">
            <Select name="state" defaultValue={company?.state ?? ""}><option value="">—</option>{US_STATES.map((s) => <option key={s}>{s}</option>)}</Select>
          </Field>
          <Field label="Phone"><Input name="phone" type="tel" defaultValue={company?.phone ?? ""} /></Field>
          <Field label="Billing / dispatch email"><Input name="email" type="email" defaultValue={company?.email ?? ""} /></Field>
          <Field label="Notes" className="sm:col-span-2"><Textarea name="notes" defaultValue={company?.notes ?? ""} /></Field>
          <div className="flex items-center gap-3 sm:col-span-2">
            {editable && <Button disabled={pending}>{company ? "Save" : "Create"}</Button>}
            {state?.message && <span className="text-sm text-emerald-700">{state.message}</span>}
          </div>
          <div className="sm:col-span-2"><ErrorNote message={state?.error} /></div>
        </fieldset>
      </form>
    </Card>
  );
}

export function ContactForm({ companyId }: { companyId: string }) {
  const [state, action, pending] = useActionState(addContact.bind(null, companyId), undefined);
  return (
    <form action={action} className="mt-3 grid gap-2">
      <Input name="name" placeholder="Name" required aria-label="Contact name" />
      <Input name="title" placeholder="Role" aria-label="Role" />
      <Input name="email" type="email" placeholder="Email" aria-label="Email" />
      <Input name="phone" type="tel" placeholder="Phone" aria-label="Phone" />
      <Button variant="secondary" disabled={pending}>Add contact</Button>
      <div><ErrorNote message={state?.error} /></div>
    </form>
  );
}

export function FmcsaButton({ companyId }: { companyId: string }) {
  const [state, action, pending] = useActionState(checkCarrierFmcsa.bind(null, companyId), undefined);
  return (
    <form action={action} className="space-y-2">
      <Button variant="secondary" disabled={pending}>{pending ? "Checking FMCSA…" : "Run FMCSA check"}</Button>
      {state?.message && <p className="text-sm text-emerald-700">{state.message}</p>}
      <ErrorNote message={state?.error} />
    </form>
  );
}
