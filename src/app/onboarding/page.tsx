"use client";
import { useActionState } from "react";
import { Check } from "lucide-react";
import { createOrganization } from "./actions";
import { Button, ErrorNote, Field, Input } from "@/components/ui";
import { Logo } from "@/components/logo";

const STEPS = ["Account", "Workspace", "Start"];

export default function Onboarding() {
  const [state, action] = useActionState(createOrganization, undefined);
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-brand-50 to-slate-50 p-6">
      <Logo className="mb-8" />
      <ol className="mb-6 flex items-center gap-2 text-xs font-medium" aria-label="Setup progress">
        {STEPS.map((s, i) => (
          <li key={s} className="flex items-center gap-2">
            <span className={`flex size-6 items-center justify-center rounded-full ${i === 0 ? "bg-emerald-500 text-white" : i === 1 ? "bg-brand-600 text-white ring-4 ring-brand-100" : "bg-white text-slate-400 ring-1 ring-slate-300"}`}>
              {i === 0 ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
            </span>
            <span className={i === 1 ? "text-slate-900" : "text-slate-500"}>{s}</span>
            {i < STEPS.length - 1 && <span className="mx-1 h-px w-8 bg-slate-300" aria-hidden />}
          </li>
        ))}
      </ol>
      <form action={action} className="w-full max-w-md space-y-5 rounded-2xl bg-white p-8 shadow-xl shadow-brand-900/5 ring-1 ring-slate-200">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Set up your brokerage</h1>
          <p className="mt-1 text-sm text-slate-500">Takes 20 seconds. You can invite your team and import customers and carriers next.</p>
        </div>
        <Field label="Company name"><Input name="name" required autoFocus placeholder="Lone Star Freight LLC" /></Field>
        <Field label="MC number (optional)" hint="Shown on invoices and rate confirmations."><Input name="mc" inputMode="numeric" placeholder="123456" /></Field>
        <ErrorNote message={state?.error} />
        <Button className="w-full py-2.5 text-[15px]">Create workspace</Button>
      </form>
    </main>
  );
}
