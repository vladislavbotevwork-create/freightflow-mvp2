// Pure parsing for FMCSA QCMobile responses (https://mobile.fmcsa.dot.gov/QCDevsite/docs/qcApi).
// Documented elements: allowToOperate (Y/N), outOfService (Y/N), legalName, dotNumber.
// Authority / insurance field names below are what the API returns in practice but are NOT
// listed on the elements page, so every field is optional and the raw JSON is stored too.

export interface CarrierSnapshot {
  legal_name: string | null;
  dot_number: string | null;
  allowed_to_operate: string | null;
  common_authority_status: string | null;
  contract_authority_status: string | null;
  broker_authority_status: string | null;
  bipd_insurance_on_file: string | null;
  out_of_service: string | null;
}

type Obj = Record<string, unknown>;
const str = (v: unknown) => (v === undefined || v === null || v === "" ? null : String(v));

/** Accepts both shapes: {content:{carrier}} (by DOT) and {content:[{carrier}]} (by MC docket). */
export function extractCarrier(json: unknown): Obj | null {
  const content = (json as Obj | null)?.content;
  if (!content) return null;
  const first = Array.isArray(content) ? content[0] : content;
  const carrier = (first as Obj | undefined)?.carrier;
  return carrier && typeof carrier === "object" ? (carrier as Obj) : null;
}

const AUTH: Record<string, string> = { A: "Active", I: "Inactive", N: "None" };
const auth = (v: unknown) => { const s = str(v); return s ? AUTH[s] ?? s : null; };
const yn = (v: unknown) => { const s = str(v); return s === "Y" ? "Yes" : s === "N" ? "No" : s; };

export function toSnapshot(c: Obj): CarrierSnapshot {
  const bipd = str(c.bipdInsuranceOnFile);
  return {
    legal_name: str(c.legalName),
    dot_number: str(c.dotNumber),
    allowed_to_operate: yn(c.allowToOperate ?? c.allowedToOperate),
    common_authority_status: auth(c.commonAuthorityStatus),
    contract_authority_status: auth(c.contractAuthorityStatus),
    broker_authority_status: auth(c.brokerAuthorityStatus),
    // Assumption: FMCSA reports BIPD coverage in thousands of dollars ("750" = $750,000).
    bipd_insurance_on_file: bipd && /^\d+$/.test(bipd) ? `$${Number(bipd).toLocaleString("en-US")}K` : bipd,
    out_of_service: yn(c.outOfService),
  };
}

/** Short warnings a dispatcher should see before tendering. Empty = nothing flagged. */
export function snapshotWarnings(s: Partial<CarrierSnapshot>): string[] {
  const w: string[] = [];
  if (s.allowed_to_operate === "No") w.push("Not allowed to operate");
  if (s.out_of_service === "Yes") w.push("Out-of-service order");
  if (s.common_authority_status !== "Active" && s.contract_authority_status !== "Active") w.push("No active operating authority");
  if (!s.bipd_insurance_on_file || s.bipd_insurance_on_file === "$0K") w.push("No liability insurance on file");
  return w;
}
