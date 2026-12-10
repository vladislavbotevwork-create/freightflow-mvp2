"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, Building2, FileText, LayoutDashboard, Settings, Truck, Package } from "lucide-react";

const ITEMS = [
  ["/loads", "Loads", Package], ["/dashboard", "Dashboard", LayoutDashboard], ["/billing", "Billing", FileText],
  ["/customers", "Customers", Building2], ["/carriers", "Carriers", Truck], ["/reports", "Reports", BarChart3],
  ["/settings", "Settings", Settings],
] as const;

export function NavLinks() {
  const path = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto px-3 pb-3 [scrollbar-width:none] lg:flex-col lg:gap-0.5 lg:pb-0">
      {ITEMS.map(([href, label, Icon]) => {
        const active = path === href || path.startsWith(href + "/");
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined}
            className={`group flex items-center gap-3 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors ${active ? "bg-white/10 text-white" : "text-brand-100/70 hover:bg-white/5 hover:text-white"}`}>
            <Icon className={`size-4 shrink-0 ${active ? "text-sky-300" : "text-brand-200/60 group-hover:text-brand-100"}`} strokeWidth={2} aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
