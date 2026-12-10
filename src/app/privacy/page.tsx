import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
import { COMPANY } from "@/lib/company";
import { LegalPage } from "@/components/marketing/legal-page";

export const metadata: Metadata = { title: "Privacy policy" };

export default function Privacy() {
  const c = COMPANY;
  return (
    <LegalPage title="Privacy policy" updated="December 9, 2026">
      <p>This policy explains what information {c.legalName} (&quot;we&quot;) collects when you visit this website or use {BRAND.name}, and how we use it.</p>
      <h2>Information we collect</h2>
      <ul>
        <li><b>Account information:</b> your name, email address and password (stored hashed) when you sign up.</li>
        <li><b>Business data you enter:</b> loads, customers, carriers, rates, invoices and documents you upload. This data belongs to your company.</li>
        <li><b>Billing information:</b> handled by our payment processor, Stripe. We do not store full card numbers.</li>
        <li><b>Usage and device data:</b> pages visited, browser type and IP address, collected through server logs and cookies.</li>
      </ul>
      <h2>Cookies and advertising</h2>
      <p>We use cookies to keep you signed in. On our public pages we may also use the Meta Pixel to measure how our ads perform and to show our ads to people who visited the site. Meta may collect information from your browser for this purpose under its own data policy. You can control ad personalization in your Facebook or Instagram ad settings, and block third-party cookies in your browser.</p>
      <h2>How we use information</h2>
      <ul>
        <li>To provide, secure and support the service.</li>
        <li>To send account emails such as sign-up confirmation and password resets.</li>
        <li>To measure and improve our website and advertising.</li>
      </ul>
      <p>We do not sell your personal information. We do not use your business data (loads, customers, carriers, documents) for advertising.</p>
      <h2>Who we share it with</h2>
      <p>Service providers that run the service for us, such as hosting (Vercel), database and file storage (Supabase), payments (Stripe) and email delivery. They may only use the data to provide their service to us. We may also disclose information if the law requires it.</p>
      <h2>Data retention and deletion</h2>
      <p>We keep your data while your account is active. You can ask us to delete your account and data at any time by emailing {c.email}. We delete it within 30 days, except where the law requires us to keep records.</p>
      <h2>Security</h2>
      <p>Each company&apos;s data is separated at the database level, documents are stored in private storage, and connections are encrypted. No system is perfectly secure, but we work to protect your data.</p>
      <h2>Your rights</h2>
      <p>Depending on where you live, you may have the right to access, correct or delete your personal information. Email {c.email} and we will respond within 30 days.</p>
      <h2>Children</h2>
      <p>{BRAND.name} is a business tool and is not intended for anyone under 18.</p>
      <h2>Changes</h2>
      <p>If we change this policy, we will update the date above and, for significant changes, notify account owners by email.</p>
      <h2>Contact</h2>
      <p>{c.legalName}, {c.address}. Email: {c.email}</p>
    </LegalPage>
  );
}
