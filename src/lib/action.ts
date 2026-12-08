import { z } from "zod";

export type ActionState = { ok?: boolean; error?: string; message?: string } | undefined;

/** Turn Postgres / Supabase errors into messages a broker can act on. */
export function friendlyError(e: unknown): string {
  const msg = (e as { message?: string })?.message ?? String(e);
  if (/row-level security|forbidden|permission denied/i.test(msg)) return "Your role doesn't allow this action. Ask an owner or admin.";
  if (/duplicate key/i.test(msg)) return "That record already exists.";
  if (/violates foreign key/i.test(msg)) return "A linked record is missing or belongs to another company.";
  if (/violates check constraint/i.test(msg)) return "One of the values isn't allowed. Check amounts and dates.";
  return msg.replace(/^.*?ERROR:\s*/, "");
}

export function zodMessage(e: z.ZodError): string {
  return e.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ");
}

/** Empty strings from forms become null. */
export const opt = z.string().trim().transform((v) => (v === "" ? null : v)).nullable().optional();
