import Link from "next/link";
import { requireOrg } from "@/lib/org";
import { BRAND } from "@/lib/brand";
import { signOut } from "@/app/login/actions";
import { NavLinks } from "./nav";
import { hasAccess } from "@/lib/billing/plan";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const org = await requireOrg();
  const trialDays = Math.max(0, Math.ceil((Date.parse(org.trialEndsAt) - Date.now()) / 86_400_000));
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[232px_1fr]">
      <aside className="border-b border-slate-200 bg-white lg:sticky lg:top-0 lg:h-screen lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between px-5 py-4 lg:block">
          <Link href="/dashboard" className="text-base font-semibold text-brand-900">{BRAND.name}</Link>
          <div className="text-xs text-slate-500 lg:mt-1">{org.orgName}</div>
        </div>
        <NavLinks />
        <div className="hidden px-5 py-4 text-xs text-slate-500 lg:absolute lg:bottom-0 lg:block lg:w-[232px]">
          <div className="truncate">{org.email}</div>
          <form action={signOut}><button className="mt-1 text-slate-600 hover:underline">Sign out</button></form>
        </div>
      </aside>
      <div>
        {!hasAccess(org.subscriptionStatus, org.trialEndsAt) && (
          <div className="bg-red-50 px-6 py-2 text-sm text-red-800">
            {org.subscriptionStatus === "trialing" ? "Your free trial has ended." : "Your subscription isn't active."} Your data is safe. <Link href="/settings" className="font-medium underline">Choose a plan</Link> to keep working.
          </div>
        )}
        {org.subscriptionStatus === "trialing" && trialDays > 0 && (
          <div className="bg-brand-50 px-6 py-2 text-xs text-brand-900">
            Free trial: {trialDays} day{trialDays === 1 ? "" : "s"} left. <Link href="/settings" className="font-medium underline">Choose a plan</Link>
          </div>
        )}
        <main className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
