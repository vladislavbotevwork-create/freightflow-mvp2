import { NewCompany } from "../../companies/views";

export const metadata = { title: "New carrier" };

export default function Page() {
  return <NewCompany kind="carrier" />;
}
