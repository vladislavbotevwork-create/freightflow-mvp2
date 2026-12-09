/** Customer / carrier import: column matching and row validation. Pure, shared by browser and server. */
import { US_STATES } from "@/lib/labels";

export type FieldKey =
  | "name" | "mc_number" | "dot_number" | "address" | "city" | "state" | "phone" | "email"
  | "payment_terms_days" | "notes" | "contact_name" | "contact_email" | "contact_phone";

export const FIELDS: { key: FieldKey; label: string; required?: boolean; synonyms: string[] }[] = [
  { key: "name", label: "Company name", required: true, synonyms: ["name", "company", "company name", "customer", "customer name", "carrier", "carrier name", "legal name", "business name", "account name", "shipper", "dba"] },
  { key: "mc_number", label: "MC number", synonyms: ["mc", "mc number", "mc#", "mc no", "docket", "docket number", "mc/mx", "mc mx number"] },
  { key: "dot_number", label: "DOT number", synonyms: ["dot", "dot number", "usdot", "us dot", "usdot number", "dot#"] },
  { key: "address", label: "Street address", synonyms: ["address", "street", "address 1", "address line 1", "street address", "billing address"] },
  { key: "city", label: "City", synonyms: ["city", "billing city"] },
  { key: "state", label: "State", synonyms: ["state", "st", "province", "state/province", "billing state"] },
  { key: "phone", label: "Company phone", synonyms: ["phone", "phone number", "main phone", "office phone", "telephone", "company phone"] },
  { key: "email", label: "Company email", synonyms: ["email", "e-mail", "company email", "billing email", "ap email", "accounting email"] },
  { key: "payment_terms_days", label: "Payment terms (days)", synonyms: ["terms", "payment terms", "net terms", "pay terms", "credit terms"] },
  { key: "notes", label: "Notes", synonyms: ["notes", "note", "comments", "memo"] },
  { key: "contact_name", label: "Contact name", synonyms: ["contact", "contact name", "primary contact", "dispatcher", "dispatch contact"] },
  { key: "contact_email", label: "Contact email", synonyms: ["contact email", "primary contact email", "dispatch email"] },
  { key: "contact_phone", label: "Contact phone", synonyms: ["contact phone", "cell", "mobile", "dispatch phone", "primary contact phone"] },
];

const norm = (s: string) => s.toLowerCase().replace(/\s*#/g, " number").replace(/\bno\b\.?$/, "number").replace(/[_\-.]+/g, " ").replace(/[^a-z0-9#/ ]/g, "").replace(/\s+/g, " ").trim();

export type Mapping = Partial<Record<FieldKey, string>>;

/** Guesses which CSV column feeds each field. Exact synonym matches win over partial ones. */
export function autoMap(headers: string[]): Mapping {
  const used = new Set<string>();
  const map: Mapping = {};
  for (const pass of ["exact", "contains"] as const) {
    for (const f of FIELDS) {
      if (map[f.key]) continue;
      const h = headers.find((h) => {
        if (used.has(h)) return false;
        const n = norm(h);
        return pass === "exact" ? f.synonyms.includes(n) : n.length > 1 && f.synonyms.some((s) => s.length > 3 && n.includes(s));
      });
      if (h) { map[f.key] = h; used.add(h); }
    }
  }
  return map;
}

export interface CompanyRow {
  name: string;
  mc_number: string | null; dot_number: string | null;
  address: string | null; city: string | null; state: string | null;
  phone: string | null; email: string | null;
  payment_terms_days: number | null; notes: string | null;
  contact: { name: string; email: string | null; phone: string | null } | null;
}

const STATE_NAMES: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA", colorado: "CO", connecticut: "CT", delaware: "DE",
  "district of columbia": "DC", florida: "FL", georgia: "GA", hawaii: "HI", idaho: "ID", illinois: "IL", indiana: "IN", iowa: "IA",
  kansas: "KS", kentucky: "KY", louisiana: "LA", maine: "ME", maryland: "MD", massachusetts: "MA", michigan: "MI", minnesota: "MN",
  mississippi: "MS", missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV", "new hampshire": "NH", "new jersey": "NJ",
  "new mexico": "NM", "new york": "NY", "north carolina": "NC", "north dakota": "ND", ohio: "OH", oklahoma: "OK", oregon: "OR",
  pennsylvania: "PA", "rhode island": "RI", "south carolina": "SC", "south dakota": "SD", tennessee: "TN", texas: "TX", utah: "UT",
  vermont: "VT", virginia: "VA", washington: "WA", "west virginia": "WV", wisconsin: "WI", wyoming: "WY",
};

const blank = (v: string | undefined) => { const t = (v ?? "").trim(); return t === "" ? null : t; };
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function number(v: string | null, label: string, errors: string[]) {
  if (!v) return null;
  const d = v.replace(/^(MC|MX|FF|DOT|USDOT)[-\s#:]*/i, "").replace(/\D/g, "");
  if (d === "") return null;
  if (d.length > 8) { errors.push(`${label} has more than 8 digits`); return null; }
  return d.replace(/^0+(?=\d)/, "");
}

/** Turns one CSV row into a company, or explains why it can't be imported. */
export function mapRow(row: Record<string, string>, mapping: Mapping): { value?: CompanyRow; errors: string[] } {
  const get = (k: FieldKey) => (mapping[k] ? blank(row[mapping[k]!]) : null);
  const errors: string[] = [];
  const name = get("name");
  if (!name) errors.push("Company name is empty");
  else if (name.length > 200) errors.push("Company name is longer than 200 characters");

  let state = get("state");
  if (state) {
    const s = STATE_NAMES[state.toLowerCase()] ?? state.toUpperCase();
    if (US_STATES.includes(s)) state = s; else { errors.push(`"${state}" is not a US state`); state = null; }
  }
  let email = get("email")?.toLowerCase() ?? null;
  if (email && !EMAIL.test(email)) { errors.push(`"${email}" is not a valid email`); email = null; }

  let terms: number | null = null;
  const t = get("payment_terms_days");
  if (t) {
    const m = t.match(/\d+/);
    const n = m ? Number(m[0]) : /due on receipt|cod|quick ?pay/i.test(t) ? 0 : NaN;
    if (Number.isInteger(n) && n >= 0 && n <= 180) terms = n; else errors.push(`Payment terms "${t}" must be 0–180 days`);
  }

  const contactName = get("contact_name");
  let contactEmail = get("contact_email")?.toLowerCase() ?? null;
  if (contactEmail && !EMAIL.test(contactEmail)) { errors.push(`"${contactEmail}" is not a valid contact email`); contactEmail = null; }
  const contactPhone = get("contact_phone");

  const value: CompanyRow = {
    name: name ?? "",
    mc_number: number(get("mc_number"), "MC number", errors),
    dot_number: number(get("dot_number"), "DOT number", errors),
    address: get("address"), city: get("city"), state, phone: get("phone"), email,
    payment_terms_days: terms, notes: get("notes"),
    contact: contactName || contactEmail || contactPhone
      ? { name: contactName ?? contactEmail ?? contactPhone!, email: contactEmail, phone: contactPhone }
      : null,
  };
  return errors.length && !name ? { errors } : { value, errors };
}

/** Key used to spot the same company twice: MC number when known, else the name. */
export const dedupeKey = (c: { name: string; mc_number: string | null }) =>
  c.mc_number ? `mc:${c.mc_number}` : `name:${c.name.toLowerCase().replace(/[^a-z0-9]/g, "")}`;

export const MAX_IMPORT_ROWS = 2000;
