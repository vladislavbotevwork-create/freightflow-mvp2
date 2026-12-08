"use server";
import { z } from "zod";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";
import type { ActionState } from "@/lib/action";

const creds = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(8, "Use at least 8 characters") });
const safeNext = (n: unknown) => (typeof n === "string" && n.startsWith("/") && !n.startsWith("//") ? n : "/dashboard");

export async function signIn(_: ActionState, form: FormData): Promise<ActionState> {
  const p = creds.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!p.success) return { error: p.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(p.data);
  if (error) return { error: "Email or password is incorrect." };
  await supabase.rpc("accept_invitations");
  redirect(safeNext(form.get("next")));
}

export async function signUp(_: ActionState, form: FormData): Promise<ActionState> {
  const p = creds.extend({ full_name: z.string().trim().min(2, "Enter your name") }).safeParse({
    email: form.get("email"), password: form.get("password"), full_name: form.get("full_name"),
  });
  if (!p.success) return { error: p.error.issues[0].message };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: p.data.email, password: p.data.password,
    options: { data: { full_name: p.data.full_name }, emailRedirectTo: `${env.APP_URL}/auth/callback` },
  });
  if (error) return { error: error.message };
  if (!data.session) return { ok: true, message: "Check your email to confirm your account, then sign in." };
  await supabase.rpc("accept_invitations");
  redirect("/dashboard");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
