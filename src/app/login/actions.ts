"use server";
import { z } from "zod";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";
import type { ActionState } from "@/lib/action";
import { safeNext } from "@/lib/safe-next";
import { parsePlan } from "@/lib/billing/plan";

const creds = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(8, "Use at least 8 characters") });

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
  const plan = parsePlan(form.get("plan"));
  const { data, error } = await supabase.auth.signUp({
    email: p.data.email, password: p.data.password,
    // The plan picked on the pricing page rides along until the workspace exists, then opens checkout.
    options: { data: { full_name: p.data.full_name, ...(plan ? { plan } : {}) }, emailRedirectTo: `${env.APP_URL}/auth/callback` },
  });
  if (error) return { error: error.message };
  if (!data.session) return { ok: true, message: "Check your email to confirm your account, then sign in." };
  await supabase.rpc("accept_invitations");
  redirect("/loads");
}

export async function requestPasswordReset(_: ActionState, form: FormData): Promise<ActionState> {
  const p = z.string().trim().toLowerCase().email("Enter a valid email").safeParse(form.get("email"));
  if (!p.success) return { error: p.error.issues[0].message };
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(p.data, { redirectTo: `${env.APP_URL}/account/password` });
  // Same answer whether or not the account exists, so emails can't be probed.
  return { ok: true, message: "If an account exists for that email, a reset link is on its way." };
}

export async function updatePassword(_: ActionState, form: FormData): Promise<ActionState> {
  const p = z.object({
    password: z.string().min(8, "Use at least 8 characters"),
    confirm: z.string(),
  }).refine((v) => v.password === v.confirm, { message: "Passwords don't match" })
    .safeParse({ password: form.get("password"), confirm: form.get("confirm") });
  if (!p.success) return { error: p.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: p.data.password });
  if (error) return { error: error.message };
  redirect("/loads");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
