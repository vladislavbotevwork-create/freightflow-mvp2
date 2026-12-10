import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { Logo } from "@/components/logo";
import { AuthForm } from "./form";
import { parsePlan } from "@/lib/billing/plan";

export const metadata = { title: "Sign in" };

const POINTS = [
  "Profit on every load, customer, lane and carrier",
  "Delivered loads flagged until they're invoiced",
  "Open invoices and carrier bills in one view",
];

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; mode?: string; error?: string; plan?: string }> }) {
  const { next, mode, error, plan } = await searchParams;
  const signup = mode === "signup";
  return (
    <main className="grid min-h-screen bg-white lg:grid-cols-[1.05fr_1fr]">
      <section className="relative hidden overflow-hidden bg-brand-950 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden className="pointer-events-none absolute -right-32 -top-32 size-[28rem] rounded-full bg-brand-600/30 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-40 -left-20 size-[24rem] rounded-full bg-sky-500/10 blur-3xl" />
        <Link href="/" className="relative"><Logo tone="light" /></Link>
        <div className="relative">
          <h1 className="max-w-md text-4xl font-bold leading-tight tracking-tight">Know your profit on every load.</h1>
          <p className="mt-4 max-w-md text-lg text-brand-100/80">
            Loads, rate cons, PODs, invoices and AR in one place, built for freight brokerages with 2–15 people.
          </p>
          <ul className="mt-8 space-y-3">
            {POINTS.map((p) => (
              <li key={p} className="flex items-center gap-3 text-brand-50"><CheckCircle2 className="size-5 shrink-0 text-emerald-400" aria-hidden />{p}</li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-brand-100/50">Your data is private to your company. Cancel anytime.</p>
      </section>
      <section className="flex items-center justify-center px-6 py-10 sm:px-10">
        <div className="w-full max-w-sm">
          <Link href="/" className="mb-10 inline-block lg:hidden"><Logo /></Link>
          <h2 className="text-2xl font-bold tracking-tight">{signup ? "Start your free trial" : "Welcome back"}</h2>
          <p className="mb-7 mt-1.5 text-sm text-slate-500">{signup ? "14 days free. No credit card needed." : "Sign in to your workspace."}</p>
          {error === "link" && (
            <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-amber-200 ring-inset">
              That link is invalid or has expired. Sign in, or request a new link.
            </p>
          )}
          <AuthForm next={next} initialMode={signup ? "up" : "in"} initialPlan={parsePlan(plan)} />
        </div>
      </section>
    </main>
  );
}
