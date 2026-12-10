import Link from "next/link";
import { LogOut } from "lucide-react";
import { requireOrg } from "@/lib/org";
import { signOut } from "@/app/login/actions";
import { Logo } from "@/components/logo";
import { NavLinks } from "./nav";
import { hasAccess } from "@/lib/billing/plan";

const initials = (s: string) => s.split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const org = await requireOrg();
  const trialDays = Math.max(0, Math.ceil((Date.parse(org.trialEndsAt) - Date.now()) / 86_400_000));
  const onTrial = org.plan === "trial" && hasAccess(org.subscriptionStatus, org.trialEndsAt);
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[240px_1fr]">
      <aside className="bg-brand-950 lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
        <div className="flex items-center justify-between gap-3 px-5 py-4 lg:py-5">
          <Link href="/loads" aria-label="Home"><Logo tone="light" /></Link>
          <div className="truncate text-xs text-brand-100/60 lg:hidden">{org.orgName}</div>
        </div>
        <div className="mx-3 mb-3 hidden rounded-lg bg-white/5 px-3 py-2 lg:block">
          <div className="text-[11px] uppercase tracking-wider text-brand-100/50">Workspace</div>
          <div className="truncate text-sm font-medium text-white">{org.orgName}</div>
        </div>
        <NavLinks />
        {onTrial && (
          <Link href="/settings#plan" className="mx-3 mt-auto hidden rounded-lg bg-gradient-to-br from-brand-600 to-brand-800 p-3 text-xs text-brand-100 ring-1 ring-white/10 transition hover:ring-white/25 lg:block">
            <div className="font-semibold text-white">{trialDays} day{trialDays === 1 ? "" : "s"} left in your trial</div>
            <div className="mt-0.5">Pick a plan to keep going →</div>
          </Link>
        )}
        <div className={`hidden items-center gap-3 border-t border-white/10 px-4 py-4 lg:flex ${onTrial ? "mt-3" : "mt-auto"}`}>
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-white">{initials(org.email)}</span>
          <div className="min-w-0 flex-1 truncate text-xs text-brand-100/80">{org.email}</div>
          <form action={signOut}>
            <button title="Sign out" aria-label="Sign out" className="rounded-md p-1.5 text-brand-100/60 transition hover:bg-white/10 hover:text-white"><LogOut className="size-4" /></button>
          </form>
        </div>
      </aside>
      <div className="min-w-0">
        {!hasAccess(org.subscriptionStatus, org.trialEndsAt) && (
          <div className="border-b border-red-200 bg-red-50 px-6 py-2.5 text-sm text-red-800">
            {org.plan === "trial" ? "Your free trial has ended." : "Your subscription isn't active."} Your data is safe. <Link href="/settings#plan" className="font-semibold underline">Choose a plan</Link> to keep working.
          </div>
        )}
        {onTrial && (
          <div className="border-b border-brand-100 bg-brand-50 px-6 py-2 text-xs text-brand-900 lg:hidden">
            Free trial: {trialDays} day{trialDays === 1 ? "" : "s"} left. <Link href="/settings#plan" className="font-semibold underline">Choose a plan</Link>
          </div>
        )}
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-10 lg:py-10">{children}</main>
      </div>
    </div>
  );
}
