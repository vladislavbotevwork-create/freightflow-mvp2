import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { AuthForm } from "./form";
import { parsePlan } from "@/lib/billing/plan";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; mode?: string; error?: string; plan?: string }> }) {
  const { next, mode, error, plan } = await searchParams;
  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <section className="hidden flex-col justify-between bg-brand-900 p-12 text-white lg:flex">
        <Link href="/" className="text-lg font-semibold">{BRAND.name}</Link>
        <div>
          <h1 className="max-w-md text-4xl font-semibold leading-tight">Know your profit on every load.</h1>
          <p className="mt-4 max-w-md text-brand-100">
            Loads, rate cons, PODs, invoices and AR in one place, built for freight brokerages with 2–15 people.
          </p>
          <ul className="mt-8 space-y-2 text-sm text-brand-100">
            <li>• Profit by load, customer, lane and carrier</li>
            <li>• Every delivered load flagged until it&apos;s invoiced</li>
            <li>• One flat price for your team</li>
          </ul>
        </div>
        <p className="text-xs text-brand-100/70">Your data is private to your company.</p>
      </section>
      <section className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden text-lg font-semibold text-brand-900">{BRAND.name}</div>
          <h2 className="mb-6 text-2xl font-semibold">{mode === "signup" ? "Start your free trial" : "Welcome back"}</h2>
          {error === "link" && (
            <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
              That link is invalid or has expired. Sign in, or request a new link.
            </p>
          )}
          <AuthForm next={next} initialMode={mode === "signup" ? "up" : "in"} initialPlan={parsePlan(plan)} />
        </div>
      </section>
    </main>
  );
}
