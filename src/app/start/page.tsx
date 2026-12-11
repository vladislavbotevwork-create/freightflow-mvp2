import { redirect } from "next/navigation";
import { Check, CreditCard, Lock, LogOut } from "lucide-react";
import { billingOn, can, requireOrgAllowNoCard } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";
import { PLANS, needsCard, parsePlan, trialDaysLeft, type PaidPlan } from "@/lib/billing/plan";
import { signOut } from "@/app/login/actions";
import { Button } from "@/components/ui";
import { Logo } from "@/components/logo";
import { startTrial } from "./actions";

export const metadata = { title: "Start your free trial" };

const STEPS = ["Account", "Workspace", "Start"];

export default async function StartPage({ searchParams }: { searchParams: Promise<{ plan?: string; error?: string; pending?: string }> }) {
  const org = await requireOrgAllowNoCard();
  if (!needsCard(org, billingOn())) redirect("/loads");
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: u } = await supabase.auth.getUser();
  const picked: PaidPlan = parsePlan(sp.plan) ?? parsePlan(u.user?.user_metadata?.plan) ?? "team";
  const onTrial = org.plan === "trial";
  const days = onTrial ? trialDaysLeft(org.trialEndsAt) : 0;
  const admin = can.admin(org.role);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-brand-50 to-slate-50 p-6">
      <Logo className="mb-8" />
      <ol className="mb-6 flex items-center gap-2 text-xs font-medium" aria-label="Setup progress">
        {STEPS.map((s, i) => (
          <li key={s} className="flex items-center gap-2">
            <span className={`flex size-6 items-center justify-center rounded-full ${i < 2 ? "bg-emerald-500 text-white" : "bg-brand-600 text-white ring-4 ring-brand-100"}`}>
              {i < 2 ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
            </span>
            <span className={i === 2 ? "text-slate-900" : "text-slate-500"}>{s}</span>
            {i < STEPS.length - 1 && <span className="mx-1 h-px w-8 bg-slate-300" aria-hidden />}
          </li>
        ))}
      </ol>

      <div className="w-full max-w-2xl space-y-5 rounded-2xl bg-white p-8 shadow-xl shadow-brand-900/5 ring-1 ring-slate-200">
        <div>
          <h1 className="text-xl font-bold tracking-tight">
            {onTrial && days >= 1 ? `Start your ${days}-day free trial` : "Choose a plan to continue"}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {onTrial && days >= 1
              ? "Add a card to verify your account. You won't be charged today. Your plan starts when the trial ends, and you can cancel anytime before that."
              : "Your workspace and data are safe. Pick a plan and add a card to keep working."}
          </p>
        </div>

        {sp.pending && (
          <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200 ring-inset">
            We&apos;re confirming your card with Stripe. This usually takes a few seconds. <a href="/start" className="font-semibold underline">Refresh</a>
          </p>
        )}
        {sp.error && (
          <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200 ring-inset">
            We couldn&apos;t open the secure checkout page. Please try again in a minute.
          </p>
        )}

        {admin ? (
          <form action={startTrial} className="space-y-5">
            <fieldset className="grid gap-3 sm:grid-cols-3">
              <legend className="sr-only">Plan</legend>
              {(Object.keys(PLANS) as PaidPlan[]).map((p) => (
                <label key={p} className="relative flex cursor-pointer flex-col rounded-xl p-4 ring-1 ring-slate-200 transition hover:ring-brand-300 has-[:checked]:bg-brand-50/50 has-[:checked]:ring-2 has-[:checked]:ring-brand-600">
                  <input type="radio" name="plan" value={p} defaultChecked={p === picked} className="sr-only" />
                  <span className="text-sm font-semibold text-slate-900">{PLANS[p].label}</span>
                  <span className="mt-1 text-2xl font-bold tracking-tight">${PLANS[p].priceUsd}<span className="text-sm font-normal text-slate-500">/mo</span></span>
                  <span className="mt-1 text-xs text-slate-500">Up to {PLANS[p].seats} users</span>
                </label>
              ))}
            </fieldset>
            <Button className="w-full py-2.5 text-[15px]"><CreditCard className="size-4" />{onTrial && days >= 1 ? "Add card and start free trial" : "Continue to secure checkout"}</Button>
            <p className="flex items-center justify-center gap-1.5 text-xs text-slate-500">
              <Lock className="size-3.5" /> Secure checkout by Stripe. We never see or store your full card number.
            </p>
          </form>
        ) : (
          <p className="rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-700 ring-1 ring-slate-200 ring-inset">
            Your workspace owner needs to add a card to start the free trial. Ask them to sign in and finish setup, then refresh this page.
          </p>
        )}

        <form action={signOut} className="border-t border-slate-100 pt-4 text-center">
          <button className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800"><LogOut className="size-3.5" />Sign out ({org.email})</button>
        </form>
      </div>
    </main>
  );
}
