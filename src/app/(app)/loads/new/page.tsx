import { redirect } from "next/navigation";
import { can, requireOrg } from "@/lib/org";
import { companiesOfType } from "@/lib/queries";
import { PageHeader } from "@/components/ui";
import { NewLoadForm } from "./form";

export const metadata = { title: "New load" };

export default async function NewLoadPage() {
  const org = await requireOrg();
  if (!can.editLoads(org.role)) redirect("/loads");
  const [customers, carriers] = await Promise.all([companiesOfType("customer"), companiesOfType("carrier")]);
  return (
    <>
      <PageHeader title="New load" subtitle="The essentials now. Add stops, accessorials and documents on the next screen." />
      <NewLoadForm customers={customers} carriers={carriers} />
    </>
  );
}
