/**
 * Pure CSS full-viewport POS shell skeleton rendered while auth membership loads.
 * Uses Tailwind md:/lg: classes only (never JS innerWidth) so desktop never flashes a mobile layout.
 */
export function PosShellSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading KadaiBook"
      className="flex min-h-dvh bg-background text-foreground lg:h-dvh lg:overflow-hidden"
    >
      {/* Desktop rail skeleton */}
      <aside className="hidden md:flex md:w-56 md:shrink-0 md:flex-col md:border-r md:border-kb-rail-border md:bg-kb-rail lg:h-dvh">
        <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-kb-rail-border px-4">
          <div className="h-8 w-8 rounded-lg bg-kb-rail-border/80" />
          <div className="h-4 w-24 rounded bg-kb-rail-border/80" />
        </div>
        <div className="flex flex-1 flex-col gap-2 p-2.5">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-11 rounded-lg bg-kb-rail-border/45" />
          ))}
        </div>
      </aside>

      {/* Main area skeleton */}
      <div className="flex min-w-0 flex-1 flex-col lg:h-dvh lg:overflow-hidden">
        <header className="flex min-h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-3 md:px-5">
          <div className="flex items-center gap-2.5">
            <div className="h-7 w-7 rounded-lg bg-secondary md:hidden" />
            <div className="h-4 w-36 rounded bg-secondary" />
            <div className="h-6 w-16 rounded-full bg-secondary" />
          </div>
          <div className="flex items-center gap-2">
            <div className="h-10 w-16 rounded-lg bg-secondary" />
            <div className="h-10 w-10 rounded-lg bg-secondary" />
          </div>
        </header>

        <main className="min-h-0 flex-1 p-3 md:p-5">
          <div className="grid gap-3 md:grid-cols-[1.25fr_1fr]">
            <div className="flex flex-col gap-3">
              <div className="h-12 rounded-lg bg-secondary/70" />
              <div className="h-48 rounded-xl border border-border bg-card" />
            </div>
            <div className="h-72 rounded-xl border border-border bg-card" />
          </div>
        </main>
      </div>
    </div>
  );
}
