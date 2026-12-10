"use client";
import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { signIn, signUp } from "./actions";
import { Button, ErrorNote, Field, Input } from "@/components/ui";
import { track } from "@/components/marketing/meta-pixel";
import { PLANS, type PaidPlan } from "@/lib/billing/plan";

export function AuthForm({ next, initialMode = "in", initialPlan }: { next?: string; initialMode?: "in" | "up"; initialPlan?: PaidPlan | null }) {
  const [mode, setMode] = useState<"in" | "up">(initialMode);
  const [plan, setPlan] = useState<PaidPlan>(initialPlan ?? "team");
  const [inState, inAction, inPending] = useActionState(signIn, undefined);
  const [upState, upAction, upPending] = useActionState(signUp, undefined);
  const state = mode === "in" ? inState : upState;
  // A finished sign-up is the conversion Meta optimizes for.
  useEffect(() => { if (upState?.ok) track("CompleteRegistration"); }, [upState]);
  return (
    <form action={mode === "in" ? inAction : upAction} className="space-y-4">
      <input type="hidden" name="next" value={next ?? ""} />
      {mode === "up" && (
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-slate-700">Plan</legend>
          <input type="hidden" name="plan" value={plan} />
          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(PLANS) as PaidPlan[]).map((k) => (
              <button key={k} type="button" aria-pressed={plan === k} onClick={() => setPlan(k)}
                className={`rounded-lg px-2 py-2.5 text-center transition ${plan === k ? "bg-brand-50 ring-2 ring-brand-600" : "bg-white ring-1 ring-slate-300 hover:bg-slate-50"}`}>
                <span className="block text-sm font-semibold">{PLANS[k].label}</span>
                <span className="block text-xs text-slate-600">${PLANS[k].priceUsd}/mo</span>
                <span className="block text-xs text-slate-500">{PLANS[k].seats} users</span>
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-slate-500">14 days free. No card needed to start.</p>
        </fieldset>
      )}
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
      <Button className="w-full py-2.5" disabled={inPending || upPending} aria-busy={inPending || upPending}>
        {(inPending || upPending) && <span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />}
        {mode === "in" ? (inPending ? "Signing in…" : "Sign in") : upPending ? "Creating your account…" : `Start free trial · ${PLANS[plan].label}`}
      </Button>
      <p className="text-center text-sm text-slate-600">
        {mode === "in" ? "New here? " : "Already have an account? "}
        <button type="button" className="font-medium text-brand-600 hover:underline" onClick={() => setMode(mode === "in" ? "up" : "in")}>
          {mode === "in" ? "Create an account" : "Sign in"}
        </button>
      </p>
    </form>
  );
}
