"use client";
import { useActionState } from "react";
import { requestPasswordReset } from "../actions";
import { Button, ErrorNote, Field, Input } from "@/components/ui";

export function ResetForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, undefined);
  return (
    <form action={action} className="space-y-4">
      <Field label="Work email"><Input name="email" type="email" autoComplete="email" required /></Field>
      <ErrorNote message={state?.error} />
      {state?.message && <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{state.message}</p>}
      <Button className="w-full" disabled={pending}>Send reset link</Button>
    </form>
  );
}
