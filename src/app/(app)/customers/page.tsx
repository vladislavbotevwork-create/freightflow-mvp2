import { CompanyList } from "../companies/views";

export const metadata = { title: "Customers" };

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  return <CompanyList kind="customer" q={(await searchParams).q} />;
}
