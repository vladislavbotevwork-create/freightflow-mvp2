import { BRAND } from "@/lib/brand";

/** Ladex mark: a rounded tile with a lane line that ends in a check, i.e. "load delivered and paid". */
export function LogoMark({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <defs>
        <linearGradient id="lx-g" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop stopColor="#3b82f6" />
          <stop offset="1" stopColor="#1e3a8a" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill="url(#lx-g)" />
      <path d="M10 8v13.5a2.5 2.5 0 0 0 2.5 2.5H15" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      <path d="m17.5 19.5 3 3 5.5-6.5" fill="none" stroke="#86efac" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ tone = "dark", className = "" }: { tone?: "dark" | "light"; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <LogoMark className="size-7" />
      <span className={`text-lg font-bold tracking-tight ${tone === "light" ? "text-white" : "text-slate-900"}`}>{BRAND.name}</span>
    </span>
  );
}
