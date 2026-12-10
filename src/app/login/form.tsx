"use client";
import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { signIn, signUp } from "./actions";
import { Button, ErrorNote, Field, Input } from "@/components/ui";
import { track } from "@/components/marketing/meta-pixel";

export function AuthForm({ next, initialMode = "in" }: { next?: string; initialMode?: "in" | "up" }) {
  const [mode, setMode] = useState<"in" | "up">(initialMode);
  const [inState, inAction, inPending] = useActionState(signIn, undefined);
  const [upState, upAction, upPending] = useActionState(signUp, undefined);
  const state = mode === "in" ? inState : upState;
  // A finished sign-up is the conversion Meta optimizes for.
  useEffect(() => { if (upState?.ok) track("CompleteRegistration"); }, [upState]);
  return (
    <form action={mode === "in" ? inAction : upAction} className="space-y-4">
      <input type="hidden" name="next" value={next ?? ""} />
      {mode === "up" && <Field label="Your name"><Input name="full_name" autoComplete="name" required /></Field>}
      <Field label="Work email"><Input name="email" type="email" autoComplete="email" required /></Field>
      <Field label="Password" hint={mode === "up" ? "At least 8 characters." : undefined}>
        <Input name="password" type="password" autoComplete={mode === "in" ? "current-password" : "new-password"} required minLength={8} />
      </Field>
      {mode === "in" && (
        <p className="-mt-2 text-right text-sm"><Link href="/login/reset" className="text-brand-600 hover:underline">Forgot password?</Link></p>
      )}
      <ErrorNote message={state?.error} />
      {state?.message && <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{state.message}</p>}
      <Button className="w-full" disabled={inPending || upPending}>{mode === "in" ? "Sign in" : "Start 14-day free trial"}</Button>
      <p className="text-center text-sm text-slate-600">
        {mode === "in" ? "New here? " : "Already have an account? "}
        <button type="button" className="font-medium text-brand-600 hover:underline" onClick={() => setMode(mode === "in" ? "up" : "in")}>
          {mode === "in" ? "Create an account" : "Sign in"}
        </button>
      </p>
    </form>
  );
}
