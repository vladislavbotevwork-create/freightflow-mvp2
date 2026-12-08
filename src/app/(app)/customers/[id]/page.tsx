import { CompanyDetail } from "../../companies/views";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ id }, { error }] = await Promise.all([params, searchParams]);
  return <CompanyDetail kind="customer" id={id} error={error} />;
}
