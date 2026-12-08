"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireOrg } from "@/lib/org";
import { parseDollars } from "@/lib/money";
import { friendlyError, type ActionState } from "@/lib/action";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date");

export async function issueInvoiceFromLoad(loadId: string) {
  await requireOrg();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("issue_invoice", { p_load: loadId });
  if (error) throw new Error(friendlyError(error));
  revalidatePath("/billing");
  revalidatePath(`/loads/${loadId}`);
  redirect(`/invoices/${data}`);
}

export async function issueInvoices(form: FormData) {
  await requireOrg();
  const ids = form.getAll("load_id").map(String).filter((s) => /^[0-9a-f-]{36}$/.test(s));
  const supabase = await createClient();
  for (const id of ids) {
    const { error } = await supabase.rpc("issue_invoice", { p_load: id });
    if (error) throw new Error(friendlyError(error));
  }
  revalidatePath("/billing");
}

export async function recordPayment(invoiceId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const org = await requireOrg();
  let amount: number;
  try { amount = parseDollars(String(form.get("amount") ?? "")); } catch { return { error: "Enter an amount like 1,250.00" }; }
  if (amount <= 0) return { error: "Payment must be more than $0." };
  const p = z.object({ paid_on: isoDate, method: z.string().max(40).optional(), reference: z.string().max(80).optional() })
    .safeParse({ paid_on: form.get("paid_on"), method: form.get("method") || undefined, reference: form.get("reference") || undefined });
  if (!p.success) return { error: p.error.issues[0].message };
  const supabase = await createClient();
  const { data: bal } = await supabase.from("invoice_balances").select("balance_cents, load_id").eq("invoice_id", invoiceId).single();
  if (bal && amount > Number(bal.balance_cents)) return { error: "Payment is larger than the open balance." };
  const { error } = await supabase.from("invoice_payments").insert({ org_id: org.orgId, invoice_id: invoiceId, amount_cents: amount, ...p.data });
  if (error) return { error: friendlyError(error) };
  revalidatePath(`/invoices/${invoiceId}`);
  revalidatePath("/billing");
  if (bal) revalidatePath(`/loads/${bal.load_id}`);
  return { ok: true, message: "Payment recorded." };
}

export async function markInvoiceSent(invoiceId: string) {
  await requireOrg();
  const supabase = await createClient();
  const { error } = await supabase.from("invoices").update({ sent_at: new Date().toISOString() }).eq("id", invoiceId);
  if (error) throw new Error(friendlyError(error));
  revalidatePath(`/invoices/${invoiceId}`);
  revalidatePath("/billing");
}

export async function voidInvoice(invoiceId: string) {
  await requireOrg();
  const supabase = await createClient();
  const { data: inv } = await supabase.from("invoice_balances").select("load_id, paid_cents").eq("invoice_id", invoiceId).single();
  if (!inv) throw new Error("Invoice not found");
  if (Number(inv.paid_cents) > 0) throw new Error("This invoice has payments. Remove them before voiding.");
  const { error } = await supabase.from("invoices").update({ voided_at: new Date().toISOString() }).eq("id", invoiceId);
  if (error) throw new Error(friendlyError(error));
  await supabase.from("loads").update({ status: "delivered" }).eq("id", inv.load_id);
  revalidatePath("/billing");
  redirect(`/loads/${inv.load_id}`);
}

export async function approveCarrierBill(billId: string) {
  await requireOrg();
  const supabase = await createClient();
  const { error } = await supabase.from("carrier_bills").update({ approved: true }).eq("id", billId);
  if (error) throw new Error(friendlyError(error));
  revalidatePath("/billing");
}

export async function payCarrierBill(billId: string, form: FormData) {
  await requireOrg();
  const paid_on = isoDate.parse(form.get("paid_on") || new Date().toISOString().slice(0, 10));
  const supabase = await createClient();
  const { data: b } = await supabase.from("carrier_bills").select("amount_cents, approved").eq("id", billId).single();
  if (!b) throw new Error("Bill not found");
  if (!b.approved) throw new Error("Approve the bill before marking it paid.");
  const { error } = await supabase.from("carrier_bills").update({ paid_on, paid_amount_cents: b.amount_cents }).eq("id", billId);
  if (error) throw new Error(friendlyError(error));
  revalidatePath("/billing");
}
