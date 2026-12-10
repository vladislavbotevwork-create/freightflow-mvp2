import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "./globals.css";
import { BRAND } from "@/lib/brand";
import { COMPANY } from "@/lib/company";
import { MetaPixel } from "@/components/marketing/meta-pixel";
import { NavProgress } from "@/components/nav-progress";

export const metadata: Metadata = {
  title: { default: BRAND.name, template: `%s · ${BRAND.name}` },
  description: BRAND.tagline,
};

export const viewport = { themeColor: "#172554" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <NavProgress />
        {children}
        {COMPANY.pixelId && <MetaPixel id={COMPANY.pixelId} />}
      </body>
    </html>
  );
}
