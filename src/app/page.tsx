import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { Logo } from "@/components/logo";
import { BRAND } from "@/lib/brand";
import { COMPANY } from "@/lib/company";
import { PLANS, type PaidPlan } from "@/lib/billing/plan";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: { absolute: `${BRAND.name} — Profit per load and invoicing for small freight brokers` },
  description: "Know your profit on every load, keep rate cons and PODs organized, and get every load invoiced and paid. Built for freight brokerages with 2–15 people.",
};

const SIGNUP = "/login?mode=signup";

function Cta({ className = "", children = "Start free trial" }: { className?: string; children?: React.ReactNode }) {
  return (
    <Link href={SIGNUP} className={`inline-flex items-center justify-center rounded-lg bg-brand-600 px-6 py-3.5 text-base font-semibold text-white shadow-sm transition hover:bg-brand-700 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${className}`}>
      {children}
    </Link>
  );
}

function MoneyCard() {
  const rows: [string, string][] = [["Customer rate", "$3,600.00"], ["Carrier pay", "−$3,150.00"], ["Other costs", "−$100.00"], ["Admin cost", "−$50.00"]];
  return (
    <figure className="w-full max-w-md overflow-hidden rounded-2xl bg-white text-slate-900 shadow-2xl ring-1 ring-slate-200">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 text-sm font-semibold text-slate-700">
        <span>Load #1042 · Dallas, TX → Atlanta, GA</span>
        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs text-emerald-700">Delivered</span>
      </div>
      {rows.map(([l, v]) => (
        <div key={l} className="flex justify-between border-b border-slate-50 px-5 py-3 text-[15px]">
          <span className="text-slate-500">{l}</span><span className="num">{v}</span>
        </div>
      ))}
      <div className="flex justify-between bg-slate-50 px-5 py-4 text-lg font-bold">
        <span>Net profit</span><span className="num text-emerald-700">$300.00 · 8.3%</span>
      </div>
      <figcaption className="px-5 py-2 text-right text-[11px] text-slate-400">Example load</figcaption>
    </figure>
  );
}

const PAINS = [
  { t: "Margins live in a spreadsheet", d: "One broken formula and you don't really know what you made last month." },
  { t: "Paperwork lives everywhere", d: "Rate cons in email, PODs in texts, BOLs in a folder somewhere." },
  { t: "Cash waits on paperwork", d: "Loads deliver, but invoices go out days later, and nobody's sure who's past due." },
];

const STEPS = [
  { t: "Book the load", d: "Customer, carrier, stops, rates and reference numbers on one screen." },
  { t: "See the profit", d: "Customer rate minus carrier pay and extra costs. Profit and margin %, calculated the same way every time." },
  { t: "Collect the documents", d: "Upload the rate con, BOL and POD to the load. A checklist shows what's still missing." },
  { t: "Get paid", d: "Delivered loads with complete paperwork move to Ready to invoice. Create the invoice and track it until it's paid." },
];

const FEATURES = [
  ["Profit per load", "Revenue, carrier pay, other costs, profit and margin % on every load."],
  ["Profit reports", "By customer, carrier and lane, plus a list of loads that lost money."],
  ["Document checklist", "Required documents per load, with missing ones flagged."],
  ["Ready to invoice", "Every delivered load you can bill today, in one list."],
  ["Invoices & AR aging", "Invoice PDFs, payments, and who is 30, 60 or 90+ days late."],
  ["Carrier bills", "What you owe each carrier, and when it's due."],
  ["Carrier snapshot", "FMCSA authority status when you add a carrier. For information only."],
  ["Team roles", "Owner, Admin, Dispatcher, Billing and Read-only access."],
];

const FAQ = [
  ["Who is this for?", "Freight brokerages with roughly 2–15 people that run loads out of spreadsheets, email and folders today. If you need EDI and deep integrations, a full TMS is probably a better fit."],
  ["Do I need a credit card for the trial?", "No. The trial is free for 14 days. You pick a plan only if you want to keep going."],
  ["Is my data private?", "Yes. Each company's data is kept separate at the database level, documents are stored privately, and only people you invite can see them."],
  ["Do you track trucks with GPS?", "No. You update load status yourself. We'd rather not promise tracking we can't do reliably."],
  ["Does it replace my load board?", "No. Keep using your load board to find capacity. " + BRAND.name + " handles everything after the load is booked."],
  ["Is there a contract?", "No. Monthly plans, cancel anytime."],
];

export default async function Home() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) redirect("/loads");

  return (
    <div className="bg-white text-slate-900">
      <header className="sticky top-0 z-10 border-b border-slate-100 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3">
          <Link href="/" aria-label={`${BRAND.name} home`}><Logo /></Link>
          <nav className="flex items-center gap-2 sm:gap-4">
            <a href="#pricing" className="hidden text-sm font-medium text-slate-600 hover:text-slate-900 sm:block">Pricing</a>
            <Link href="/login" className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">Sign in</Link>
            <Link href={SIGNUP} className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700">Start free trial</Link>
          </nav>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="bg-brand-900 text-white">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-16 sm:py-24 lg:grid-cols-2">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wide text-blue-300">For small freight brokerages</p>
              <h1 className="mt-3 text-4xl font-bold leading-[1.05] tracking-tight sm:text-6xl">Know your profit on every load.</h1>
              <p className="mt-5 max-w-xl text-lg text-slate-300">
                {BRAND.name} is the back office for brokerages with 2–15 people: profit per load, rate cons and PODs, invoicing and receivables in one simple app.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Cta />
                {COMPANY.bookingUrl && (
                  <a href={COMPANY.bookingUrl} className="inline-flex items-center rounded-lg px-5 py-3.5 font-semibold text-white ring-1 ring-white/30 hover:bg-white/10">Book a 15-minute walkthrough</a>
                )}
              </div>
              <p className="mt-4 text-sm text-slate-400">14 days free. No credit card. Cancel anytime.</p>
            </div>
            <div className="flex justify-center lg:justify-end"><MoneyCard /></div>
          </div>
        </section>

        {/* Pain */}
        <section className="mx-auto max-w-6xl px-5 py-16 sm:py-20">
          <h2 className="text-center text-3xl font-bold tracking-tight">Sound familiar?</h2>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {PAINS.map((p) => (
              <div key={p.t} className="rounded-xl bg-slate-50 p-6 ring-1 ring-slate-200">
                <h3 className="font-semibold">{p.t}</h3>
                <p className="mt-2 text-slate-600">{p.d}</p>
              </div>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section className="bg-slate-50">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:py-20">
            <h2 className="text-center text-3xl font-bold tracking-tight">From booked to paid, in one place</h2>
            <ol className="mt-10 grid gap-5 md:grid-cols-4">
              {STEPS.map((s, i) => (
                <li key={s.t} className="rounded-xl bg-white p-6 ring-1 ring-slate-200">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-600 text-sm font-bold text-white">{i + 1}</span>
                  <h3 className="mt-4 font-semibold">{s.t}</h3>
                  <p className="mt-2 text-sm text-slate-600">{s.d}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Features */}
        <section className="mx-auto max-w-6xl px-5 py-16 sm:py-20">
          <h2 className="text-center text-3xl font-bold tracking-tight">Everything a small brokerage needs. Nothing it doesn&apos;t.</h2>
          <dl className="mt-10 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map(([t, d]) => (
              <div key={t}>
                <dt className="flex items-center gap-2 font-semibold"><span className="text-emerald-600">✓</span>{t}</dt>
                <dd className="mt-1 text-sm text-slate-600">{d}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Pricing */}
        <section id="pricing" className="scroll-mt-16 bg-slate-50">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:py-20">
            <h2 className="text-center text-3xl font-bold tracking-tight">One flat price for your team</h2>
            <p className="mt-3 text-center text-slate-600">Every plan has every feature and no load limits. You only choose how many people need access.</p>
            <div className="mt-10 grid gap-5 md:grid-cols-3">
              {(Object.keys(PLANS) as PaidPlan[]).map((k) => {
                const p = PLANS[k];
                const hot = k === "team";
                return (
                  <div key={k} className={`flex flex-col rounded-2xl transition hover:shadow-md bg-white p-7 ${hot ? "ring-2 ring-brand-600" : "ring-1 ring-slate-200"}`}>
                    <div className="flex items-center justify-between">
                      <h3 className="text-lg font-semibold">{p.label}</h3>
                      {hot && <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-700">Most popular</span>}
                    </div>
                    <p className="mt-4"><span className="text-4xl font-bold">${p.priceUsd}</span><span className="text-slate-500">/month</span></p>
                    <p className="mt-2 text-slate-600">Up to {p.seats} users</p>
                    <Link href={`${SIGNUP}&plan=${k}`} className={`mt-6 inline-flex w-full items-center justify-center rounded-lg px-6 py-3.5 text-base font-semibold transition active:scale-[0.98] ${hot ? "bg-brand-600 text-white hover:bg-brand-700" : "bg-white text-brand-700 ring-1 ring-slate-300 hover:bg-slate-50"}`}>Choose {p.label}</Link>
                    <p className="mt-2 text-center text-xs text-slate-500">14 days free, then ${p.priceUsd}/mo</p>
                  </div>
                );
              })}
            </div>
            <p className="mt-6 text-center text-sm text-slate-500">Prices in USD. 14-day free trial on every plan. Cancel anytime.</p>
          </div>
        </section>

        {/* FAQ */}
        <section className="mx-auto max-w-3xl px-5 py-16 sm:py-20">
          <h2 className="text-center text-3xl font-bold tracking-tight">Questions</h2>
          <div className="mt-8 divide-y divide-slate-200 border-y border-slate-200">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between font-medium">
                  {q}<span className="text-slate-400 transition group-open:rotate-45">+</span>
                </summary>
                <p className="mt-2 text-slate-600">{a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Final CTA */}
        <section className="bg-brand-900 text-white">
          <div className="mx-auto max-w-6xl px-5 py-16 text-center sm:py-20">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Stop guessing what you made last month.</h2>
            <p className="mt-3 text-slate-300">Set up your first load in a few minutes. Free for 14 days.</p>
            <Cta className="mt-8" />
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-100">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-8 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} {COMPANY.legalName} · {COMPANY.address}</p>
          <nav className="flex gap-5">
            <Link href="/privacy" className="hover:text-slate-900">Privacy</Link>
            <Link href="/terms" className="hover:text-slate-900">Terms</Link>
            <a href={`mailto:${COMPANY.email}`} className="hover:text-slate-900">Contact</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
