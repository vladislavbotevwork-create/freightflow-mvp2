"use client";
import { useActionState } from "react";
import { createOrganization } from "./actions";
import { Button, ErrorNote, Field, Input } from "@/components/ui";

export default function Onboarding() {
  const [state, action, pending] = useActionState(createOrganization, undefined);
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <form action={action} className="w-full max-w-md space-y-4 rounded-lg bg-white p-8 ring-1 ring-slate-200">
        <h1 className="text-xl font-semibold">Set up your brokerage</h1>
        <p className="text-sm text-slate-500">You can invite your team and import loads next.</p>
        <Field label="Company name"><Input name="name" required placeholder="Lone Star Freight LLC" /></Field>
        <Field label="MC number (optional)" hint="Shown on invoices and rate confirmations."><Input name="mc" inputMode="numeric" placeholder="123456" /></Field>
        <ErrorNote message={state?.error} />
        <Button className="w-full" disabled={pending}>Create workspace</Button>
      </form>
    </main>
  );
}
