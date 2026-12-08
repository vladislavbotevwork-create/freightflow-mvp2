import { NewCompany } from "../../companies/views";

export const metadata = { title: "New customer" };

export default function Page() {
  return <NewCompany kind="customer" />;
}
