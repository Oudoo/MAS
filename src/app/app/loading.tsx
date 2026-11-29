export default function WorkspaceLoading() {
  return (
    <div aria-busy="true" aria-live="polite" className="animate-pulse">
      <span className="sr-only">Loading…</span>
      <div className="mb-6 h-10 w-64 rounded-lg bg-paper-2" />
      <div className="grid gap-5 xl:grid-cols-[1.35fr_1fr]">
        <div className="h-72 rounded-[var(--radius-card)] bg-paper-2" />
        <div className="h-72 rounded-[var(--radius-card)] bg-paper-2" />
      </div>
    </div>
  );
}
