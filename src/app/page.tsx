import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SalesPage, salesMetadata } from "@/components/marketing/sales-page";

export const metadata = salesMetadata;

export default async function Home() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) redirect("/loads");
  return <SalesPage />;
}
