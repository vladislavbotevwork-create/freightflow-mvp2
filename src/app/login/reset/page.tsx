import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { ResetForm } from "./form";

export const metadata = { title: "Reset password" };

export default function ResetPage() {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-lg font-semibold text-brand-900">{BRAND.name}</div>
        <h1 className="mb-2 text-2xl font-semibold">Reset your password</h1>
        <p className="mb-6 text-sm text-slate-600">We&apos;ll email you a link to choose a new one.</p>
        <ResetForm />
        <p className="mt-6 text-center text-sm"><Link href="/login" className="font-medium text-brand-600 hover:underline">Back to sign in</Link></p>
      </div>
    </main>
  );
}
