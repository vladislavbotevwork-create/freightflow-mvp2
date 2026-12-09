"use client";
import { useActionState } from "react";
import { updatePassword } from "@/app/login/actions";
import { Button, ErrorNote, Field, Input } from "@/components/ui";

export function PasswordForm() {
  const [state, action, pending] = useActionState(updatePassword, undefined);
  return (
    <form action={action} className="space-y-4">
      <Field label="New password" hint="At least 8 characters.">
        <Input name="password" type="password" autoComplete="new-password" required minLength={8} />
      </Field>
      <Field label="Confirm password">
        <Input name="confirm" type="password" autoComplete="new-password" required minLength={8} />
      </Field>
      <ErrorNote message={state?.error} />
      <Button className="w-full" disabled={pending}>Save password</Button>
    </form>
  );
}
