import { redirect } from "next/navigation";
import { PageHeader, LinkButton } from "@/components/ui";
import { can, requireOrg } from "@/lib/org";
import { ImportWizard } from "../../companies/import-wizard";

export const metadata = { title: "Import carriers" };

export default async function Page() {
  const org = await requireOrg();
  if (!can.editCompanies(org.role)) redirect("/carriers");
  return (
    <>
      <PageHeader title="Import carriers" subtitle="Bring your list over from another system in a couple of minutes."
        actions={<LinkButton variant="secondary" href="/carriers">Cancel</LinkButton>} />
      <div className="max-w-4xl"><ImportWizard kind="carrier" /></div>
    </>
  );
}
