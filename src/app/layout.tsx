import type { Metadata } from "next";
import "./globals.css";
import { BRAND } from "@/lib/brand";
import { COMPANY } from "@/lib/company";
import { MetaPixel } from "@/components/marketing/meta-pixel";

export const metadata: Metadata = {
  title: { default: BRAND.name, template: `%s · ${BRAND.name}` },
  description: BRAND.tagline,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        {children}
        {COMPANY.pixelId && <MetaPixel id={COMPANY.pixelId} />}
      </body>
    </html>
  );
}
