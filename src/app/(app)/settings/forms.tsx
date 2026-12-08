"use client";
import { useActionState } from "react";
import { inviteMember, saveOrganization } from "./actions";
import { Button, ErrorNote, Field, Input, Select } from "@/components/ui";

export interface OrgData { name: string; mc_number: string | null; dot_number: string | null; address: string | null; phone: string | null; email: string | null; invoice_prefix: string; default_terms_days: number }

export function OrgForm({ org, editable }: { org: OrgData; editable: boolean }) {
  const [state, action, pending] = useActionState(saveOrganization, undefined);
  return (
    <form action={action}>
      <fieldset disabled={!editable} className="grid gap-3 sm:grid-cols-2">
        <Field label="Company name" className="sm:col-span-2"><Input name="name" required defaultValue={org.name} /></Field>
        <Field label="MC number"><Input name="mc_number" defaultValue={org.mc_number ?? ""} /></Field>
        <Field label="DOT number"><Input name="dot_number" defaultValue={org.dot_number ?? ""} /></Field>
        <Field label="Address (shown on invoices)" className="sm:col-span-2"><Input name="address" defaultValue={org.address ?? ""} /></Field>
        <Field label="Phone"><Input name="phone" defaultValue={org.phone ?? ""} /></Field>
        <Field label="Billing email"><Input name="email" type="email" defaultValue={org.email ?? ""} /></Field>
        <Field label="Invoice prefix" hint="Invoices are numbered like INV-1001."><Input name="invoice_prefix" defaultValue={org.invoice_prefix} /></Field>
        <Field label="Default payment terms (days)"><Input name="default_terms_days" inputMode="numeric" defaultValue={org.default_terms_days} /></Field>
        <div className="flex items-center gap-3 sm:col-span-2">
          {editable && <Button disabled={pending}>Save</Button>}
          {state?.message && <span className="text-sm text-emerald-700">{state.message}</span>}
        </div>
        <div className="sm:col-span-2"><ErrorNote message={state?.error} /></div>
      </fieldset>
    </form>
  );
}

export function InviteForm() {
  const [state, action, pending] = useActionState(inviteMember, undefined);
  return (
    <form action={action} className="mt-4 space-y-2">
      <div className="grid gap-2 sm:grid-cols-[1fr_10rem_auto]">
        <Input name="email" type="email" required placeholder="teammate@yourbrokerage.com" aria-label="Email" />
        <Select name="role" defaultValue="dispatcher" aria-label="Role">
          <option value="dispatcher">Dispatcher</option>
          <option value="billing">Billing</option>
          <option value="admin">Admin</option>
          <option value="viewer">Viewer</option>
        </Select>
        <Button disabled={pending}>Invite</Button>
      </div>
      {state?.message && <p className="text-sm text-emerald-700">{state.message}</p>}
      <ErrorNote message={state?.error} />
    </form>
  );
}
