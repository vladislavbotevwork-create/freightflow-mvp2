"use client";
import { useActionState } from "react";
import { recordPayment } from "@/app/(app)/billing/actions";
import { Button, ErrorNote, Field, Input, Select } from "@/components/ui";

export function PrintButton() {
  return <Button variant="secondary" onClick={() => window.print()}>Print / Save PDF</Button>;
}

export function PaymentForm({ invoiceId, balanceCents }: { invoiceId: string; balanceCents: number }) {
  const [state, action, pending] = useActionState(recordPayment.bind(null, invoiceId), undefined);
  return (
    <form action={action} className="space-y-2 rounded-lg bg-white p-4 ring-1 ring-slate-200">
      <h2 className="text-sm font-semibold">Record payment</h2>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Amount"><Input name="amount" inputMode="decimal" defaultValue={(balanceCents / 100).toFixed(2)} /></Field>
        <Field label="Paid on"><Input type="date" name="paid_on" defaultValue={new Date().toISOString().slice(0, 10)} /></Field>
        <Field label="Method"><Select name="method" defaultValue="ACH"><option>ACH</option><option>Check</option><option>Wire</option><option>Card</option><option>Factoring</option><option>Other</option></Select></Field>
        <Field label="Reference"><Input name="reference" placeholder="Check # / trace" /></Field>
      </div>
      <ErrorNote message={state?.error} />
      {state?.message && <p className="text-sm text-emerald-700">{state.message}</p>}
      <Button disabled={pending}>Record payment</Button>
    </form>
  );
}
