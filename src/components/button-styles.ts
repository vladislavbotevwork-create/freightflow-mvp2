// Shared by server and client components (plain strings, no "use client").
const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600";
export const buttonBase = cx("relative inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-semibold transition-all duration-150 active:scale-[0.97]", focus);
export const buttonVariants = {
  primary: "bg-brand-600 text-white shadow-sm shadow-brand-600/20 hover:bg-brand-700 disabled:bg-brand-400 disabled:shadow-none",
  secondary: "bg-white text-slate-800 shadow-sm ring-1 ring-slate-300 ring-inset hover:bg-slate-50 hover:ring-slate-400 disabled:text-slate-400",
  danger: "bg-white text-red-700 shadow-sm ring-1 ring-red-200 ring-inset hover:bg-red-50 disabled:text-red-300",
  ghost: "text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:text-slate-400",
} as const;
