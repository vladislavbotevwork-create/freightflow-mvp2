"use client";
import { useActionState } from "react";
import { addContact, checkCarrierFmcsa, saveCompany } from "./actions";
import { Button, Card, ErrorNote, Field, Input, Select, Textarea } from "@/components/ui";
import { CATEGORY_LABEL, CUSTOMER_CATEGORIES, LEAD_SOURCES, LEAD_SOURCE_LABEL, RELATIONSHIP_LABEL, RELATIONSHIP_STATUSES, US_STATES } from "@/lib/labels";

export interface CompanyData {
  id: string; type: "customer" | "carrier" | "both"; name: string; mc_number: string | null; dot_number: string | null;
  address: string | null; city: string | null; state: string | null; phone: string | null; email: string | null;
  payment_terms_days: number | null; notes: string | null;
  zip?: string | null; website?: string | null; category?: string | null; lead_source?: string | null; lead_source_detail?: string | null;
  relationship_status?: string | null; account_owner_id?: string | null; credit_limit_cents?: number | null;
}

type Person = { id: string; name: string };

export function CompanyForm({ company, defaultType, editable = true, team = [] }: { company?: CompanyData; defaultType: "customer" | "carrier"; editable?: boolean; team?: Person[] }) {
  const [state, action, pending] = useActionState(saveCompany.bind(null, company?.id ?? null), undefined);
  const type = company?.type ?? defaultType;
  const isCustomer = defaultType === "customer";
  return (
    <Card title={company ? (isCustomer ? "Customer profile" : "Company details") : undefined}>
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
          <Field label={isCustomer ? "Pays us in (days)" : "We pay them in (days)"} hint={isCustomer ? "Payment terms, e.g. 30 for Net 30. Blank = your company default." : "Days you have to pay them."}>
            <Input name="payment_terms_days" inputMode="numeric" defaultValue={company?.payment_terms_days ?? ""} />
          </Field>
          {isCustomer && <>
            <Field label="Customer type">
              <Select name="category" defaultValue={company?.category ?? ""}><option value="">—</option>{CUSTOMER_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</Select>
            </Field>
            <Field label="Status">
              <Select name="relationship_status" defaultValue={company?.relationship_status ?? "active"}>{RELATIONSHIP_STATUSES.map((c) => <option key={c} value={c}>{RELATIONSHIP_LABEL[c]}</option>)}</Select>
            </Field>
            <Field label="Where they came from">
              <Select name="lead_source" defaultValue={company?.lead_source ?? ""}><option value="">—</option>{LEAD_SOURCES.map((c) => <option key={c} value={c}>{LEAD_SOURCE_LABEL[c]}</option>)}</Select>
            </Field>
            <Field label="Account owner" hint="Who on your team owns this customer.">
              <Select name="account_owner_id" defaultValue={company?.account_owner_id ?? ""}><option value="">—</option>{team.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
            </Field>
            <Field label="How / why they work with us" className="sm:col-span-2" hint="Who referred them, what lanes they need, why they chose you.">
              <Textarea name="lead_source_detail" defaultValue={company?.lead_source_detail ?? ""} />
            </Field>
            <Field label="Credit limit (USD)"><Input name="credit_limit" inputMode="decimal" placeholder="25,000" defaultValue={company?.credit_limit_cents != null ? (company.credit_limit_cents / 100).toFixed(2) : ""} /></Field>
            <Field label="Website"><Input name="website" defaultValue={company?.website ?? ""} placeholder="acmefoods.com" /></Field>
          </>}
          <Field label="MC number"><Input name="mc_number" inputMode="numeric" placeholder="123456" defaultValue={company?.mc_number ?? ""} /></Field>
          <Field label="DOT number"><Input name="dot_number" inputMode="numeric" defaultValue={company?.dot_number ?? ""} /></Field>
          <Field label="Address" className="sm:col-span-2"><Input name="address" defaultValue={company?.address ?? ""} /></Field>
          <Field label="City"><Input name="city" defaultValue={company?.city ?? ""} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="State">
              <Select name="state" defaultValue={company?.state ?? ""}><option value="">—</option>{US_STATES.map((s) => <option key={s}>{s}</option>)}</Select>
            </Field>
            <Field label="ZIP"><Input name="zip" inputMode="numeric" defaultValue={company?.zip ?? ""} /></Field>
          </div>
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
