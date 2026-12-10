/** Shown instantly while a page's data loads, so navigation never feels stuck. */
export default function Loading() {
  return (
    <div className="animate-pulse" aria-busy="true" aria-label="Loading">
      <div className="mb-6 h-8 w-48 rounded bg-slate-200" />
      <div className="mb-4 h-12 overflow-hidden rounded-xl bg-white shadow-card ring-1 ring-slate-200/80" />
      <div className="space-y-2 rounded-lg bg-white p-4 ring-1 ring-slate-200">
        {Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-6 rounded bg-slate-100" />)}
      </div>
    </div>
  );
}
