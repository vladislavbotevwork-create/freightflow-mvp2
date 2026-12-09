// Product name. NEXT_PUBLIC_BRAND_NAME can still override it without a code change.
export const BRAND = {
  name: process.env.NEXT_PUBLIC_BRAND_NAME || "Ladex",
  tagline: "Know your profit on every load. Get every load invoiced and paid.",
} as const;
