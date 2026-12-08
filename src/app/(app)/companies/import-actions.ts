"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { can, requireOrg } from "@/lib/org";
import { FIELDS, MAX_IMPORT_ROWS, dedupeKey, mapRow, type CompanyRow, type Mapping } from "@/lib/import/companies";

export interface ImportResult {
  error?: string;
  created?: number;
  duplicates?: number;
  invalid?: { row: number; reason: string }[];
  contacts?: number;
}

const FIELD_KEYS = new Set(FIELDS.map((f) => f.key as string));

/**
 * Imports customers or carriers. The browser sends the raw rows and the column mapping;
 * everything is validated again here, and inserts run as the user so RLS applies.
 */
export async function importCompanies(kind: "customer" | "carrier", rows: Record<string, string>[], mapping: Mapping): Promise<ImportResult> {
  const org = await requireOrg();
  if (!can.editCompanies(org.role)) return { error: "Your role can't add companies." };
  if (kind !== "customer" && kind !== "carrier") return { error: "Unknown import type." };
  if (!Array.isArray(rows) || rows.length === 0) return { error: "The file has no rows." };
  if (rows.length > MAX_IMPORT_ROWS) return { error: `Import up to ${MAX_IMPORT_ROWS} rows at a time. Split the file and try again.` };
  const cleanMap: Mapping = {};
  for (const [k, v] of Object.entries(mapping ?? {})) if (FIELD_KEYS.has(k) && typeof v === "string") cleanMap[k as keyof Mapping] = v;
  if (!cleanMap.name) return { error: "Choose which column holds the company name." };

  const supabase = await createClient();
  const { data: existing, error: exErr } = await supabase
    .from("companies").select("name, mc_number, type").eq("org_id", org.orgId).in("type", [kind, "both"]);
  if (exErr) return { error: "Couldn't read your existing companies. Try again." };
  const seen = new Set((existing ?? []).map(dedupeKey));

  const invalid: ImportResult["invalid"] = [];
  const toInsert: CompanyRow[] = [];
  let duplicates = 0;
  rows.forEach((raw, i) => {
    const r = mapRow(Object.fromEntries(Object.entries(raw ?? {}).map(([k, v]) => [String(k), String(v ?? "")])), cleanMap);
    if (!r.value || r.errors.length) { invalid.push({ row: i + 2, reason: r.errors.join("; ") }); return; }
    const key = dedupeKey(r.value);
    if (seen.has(key)) { duplicates++; return; }
    seen.add(key);
    toInsert.push(r.value);
  });

  let created = 0, contacts = 0;
  for (let i = 0; i < toInsert.length; i += 500) {
    const chunk = toInsert.slice(i, i + 500);
    const { data, error } = await supabase.from("companies")
      .insert(chunk.map(({ contact: _c, ...c }) => ({ ...c, type: kind, org_id: org.orgId })))
      .select("id, name, mc_number");
    if (error || !data) return { error: `Import stopped after ${created} companies: ${error?.message ?? "unknown error"}`, created, duplicates, invalid };
    created += data.length;
    const idByKey = new Map(data.map((d) => [dedupeKey(d), d.id]));
    const contactRows = chunk.flatMap((c) => {
      const id = idByKey.get(dedupeKey(c));
      return c.contact && id ? [{ ...c.contact, org_id: org.orgId, company_id: id }] : [];
    });
    if (contactRows.length) {
      const { error: cErr } = await supabase.from("contacts").insert(contactRows);
      if (!cErr) contacts += contactRows.length;
    }
  }
  revalidatePath(kind === "carrier" ? "/carriers" : "/customers");
  return { created, duplicates, invalid, contacts };
}
