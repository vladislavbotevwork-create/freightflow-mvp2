import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { Logo } from "@/components/logo";

export function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-white">
      <header className="border-b border-slate-100">
        <div className="mx-auto max-w-3xl px-5 py-4"><Link href="/" aria-label={`${BRAND.name} home`}><Logo /></Link></div>
      </header>
      <main className="mx-auto max-w-3xl px-5 py-12 text-slate-700 [&_h2]:mt-8 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-slate-900 [&_li]:ml-5 [&_li]:list-disc [&_p]:mt-3">
        <h1 className="text-3xl font-bold text-slate-900">{title}</h1>
        <p className="text-sm text-slate-500">Last updated {updated}</p>
        {children}
      </main>
    </div>
  );
}
