// Public business details shown on the landing page, privacy policy and terms.
// Set them in Vercel env vars. Until they are set, the pages show a visible placeholder.
export const COMPANY = {
  legalName: process.env.NEXT_PUBLIC_LEGAL_NAME || "[Company legal name]",
  address: process.env.NEXT_PUBLIC_BUSINESS_ADDRESS || "[Business address]",
  email: process.env.NEXT_PUBLIC_CONTACT_EMAIL || "[contact email]",
  bookingUrl: process.env.NEXT_PUBLIC_BOOKING_URL || "",
  pixelId: process.env.NEXT_PUBLIC_META_PIXEL_ID || "",
} as const;
