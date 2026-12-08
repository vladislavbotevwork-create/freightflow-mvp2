import { CompanyList } from "../companies/views";

export const metadata = { title: "Carriers" };

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  return <CompanyList kind="carrier" q={(await searchParams).q} />;
}
