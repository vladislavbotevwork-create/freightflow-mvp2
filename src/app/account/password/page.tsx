import { redirect } from "next/navigation";
import { BRAND } from "@/lib/brand";
import { createClient } from "@/lib/supabase/server";
import { PasswordForm } from "./form";

export const metadata = { title: "Set password" };

export default async function PasswordPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/account/password");
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-lg font-semibold text-brand-900">{BRAND.name}</div>
        <h1 className="mb-2 text-2xl font-semibold">Choose a password</h1>
        <p className="mb-6 text-sm text-slate-600">For {user.email}</p>
        <PasswordForm />
      </div>
    </main>
  );
}
