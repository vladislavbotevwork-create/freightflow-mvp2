import { CompanyList } from "../companies/views";

export const metadata = { title: "Carriers" };

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; alerts?: string }> }) {
  const sp = await searchParams;
  return <CompanyList kind="carrier" q={sp.q} alerts={sp.alerts === "1"} />;
}
