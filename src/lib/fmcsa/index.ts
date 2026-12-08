import "server-only";
import { env } from "@/lib/env";
import { extractCarrier, toSnapshot, type CarrierSnapshot } from "./parse";

export class FmcsaNotConfigured extends Error {}

/** Look a carrier up by DOT or MC (docket) number. Returns null when FMCSA has no record. */
export async function lookupCarrier(by: { mc?: string | null; dot?: string | null }): Promise<{ snapshot: CarrierSnapshot; raw: unknown } | null> {
  if (!env.FMCSA_WEB_KEY) throw new FmcsaNotConfigured("FMCSA lookups aren't set up yet (FMCSA_WEB_KEY is missing).");
  const base = "https://mobile.fmcsa.dot.gov/qc/services/carriers";
  const path = by.dot ? `/${encodeURIComponent(by.dot)}` : by.mc ? `/docket-number/${encodeURIComponent(by.mc)}` : null;
  if (!path) return null;
  const res = await fetch(`${base}${path}?webKey=${encodeURIComponent(env.FMCSA_WEB_KEY)}`, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`FMCSA lookup failed (HTTP ${res.status}). Try again in a minute.`);
  const raw: unknown = await res.json();
  const carrier = extractCarrier(raw);
  return carrier ? { snapshot: toSnapshot(carrier), raw } : null;
}
