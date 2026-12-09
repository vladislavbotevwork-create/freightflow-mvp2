import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
import { COMPANY } from "@/lib/company";
import { LegalPage } from "@/components/marketing/legal-page";

export const metadata: Metadata = { title: "Terms of service" };

export default function Terms() {
  const c = COMPANY;
  return (
    <LegalPage title="Terms of service" updated="December 9, 2026">
      <p>These terms are an agreement between you (and the company you sign up for) and {c.legalName} for the use of {BRAND.name}. By creating an account you accept them.</p>
      <h2>The service</h2>
      <p>{BRAND.name} is online software for managing freight loads, documents, invoices and receivables. We may improve or change features over time.</p>
      <h2>Free trial and billing</h2>
      <p>New accounts get a 14-day free trial. After the trial, continued use requires a paid monthly plan. Plans renew each month until cancelled. You can cancel anytime; access continues until the end of the paid period. Fees already paid are not refunded, except where the law requires it.</p>
      <h2>Your account</h2>
      <p>You are responsible for keeping your login secure and for everything done under your account, including by users you invite. You must give accurate information and be at least 18.</p>
      <h2>Your data</h2>
      <p>You own the data you enter and upload. You give us permission to store and process it only to provide the service. You can export or delete it by contacting us. You are responsible for having the right to upload the documents and information you put in the service.</p>
      <h2>Acceptable use</h2>
      <p>Do not use the service for anything illegal, upload malware, try to access other companies&apos; data, or overload or reverse engineer the service.</p>
      <h2>Information, not advice</h2>
      <p>Profit calculations depend on the numbers you enter. Carrier information from FMCSA is shown as provided by the government source and may be incomplete or out of date. It is not a carrier vetting or fraud-prevention service. You remain responsible for your business, tax and compliance decisions.</p>
      <h2>Availability and warranty</h2>
      <p>We work to keep the service available and your data safe, but the service is provided &quot;as is&quot; without warranties of any kind, to the extent the law allows.</p>
      <h2>Limitation of liability</h2>
      <p>To the extent the law allows, our total liability for any claim is limited to the amount you paid us in the 3 months before the claim, and we are not liable for indirect or consequential losses such as lost profits.</p>
      <h2>Ending the agreement</h2>
      <p>You can stop using the service and cancel anytime. We may suspend accounts that break these terms or don&apos;t pay.</p>
      <h2>Changes</h2>
      <p>We may update these terms. If we make significant changes, we will notify account owners by email before they take effect.</p>
      <h2>Contact</h2>
      <p>{c.legalName}, {c.address}. Email: {c.email}</p>
    </LegalPage>
  );
}
