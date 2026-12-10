/** Instant feedback while a server-rendered page loads (first visit can take a moment on a cold start). */
export function PageSpinner({ label = "Loading…" }: { label?: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center" role="status" aria-live="polite">
      <div className="flex items-center gap-3 text-slate-600">
        <span className="size-5 animate-spin rounded-full border-2 border-slate-300 border-t-brand-600" aria-hidden />
        <span className="text-sm font-medium">{label}</span>
      </div>
    </main>
  );
}
