import { SalesPage, salesMetadata } from "@/components/marketing/sales-page";

// Funnel link for ads and outreach: always shows the sales page, even to signed-in users. Static, so it loads instantly.
export const metadata = { ...salesMetadata, alternates: { canonical: "/" } };

export default function Start() {
  return <SalesPage />;
}
