// Working name. An existing US TMS already uses "FreightFlow" — change before public launch.
export const BRAND = {
  name: process.env.NEXT_PUBLIC_BRAND_NAME ?? "FreightFlow",
  tagline: "Know your profit on every load. Get every load invoiced and paid.",
} as const;
