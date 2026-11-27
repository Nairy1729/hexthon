import { Skeleton } from "@/components/ui/skeleton";

/** A page header and a table of rows, the shape of every list route. Same paddings as the real page, so nothing shifts when data arrives. */
export function ListSkeleton({ title, rows = 8 }: { title: string; rows?: number }) {
  return (
    <main aria-busy="true" aria-label={`Loading ${title}`}>
      <header className="flex items-start justify-between gap-3 border-b border-border px-4 py-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-base font-semibold tracking-tight">{title}</h1>
          <Skeleton className="h-5 w-72" />
        </div>
      </header>
      <div className="flex flex-col gap-2 px-4 py-4">
        <Skeleton className="h-8 w-full" />
        {Array.from({ length: rows }, (_, index) => (
          <Skeleton key={index} className="h-8 w-full" />
        ))}
      </div>
    </main>
  );
}

/** Header, total score and four component cards: the scorecard and share pages. */
export function ScorecardSkeleton() {
  return (
    <main aria-busy="true" aria-label="Loading scorecard">
      <header className="flex items-start justify-between gap-3 border-b border-border px-4 py-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-base font-semibold tracking-tight">Scorecard</h1>
          <Skeleton className="h-5 w-80" />
        </div>
      </header>
      <div className="grid gap-4 px-4 py-4 lg:grid-cols-[280px_1fr]">
        <Skeleton className="h-48 w-full" />
        <div className="grid gap-4 sm:grid-cols-2">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-40 w-full" />
          ))}
        </div>
      </div>
    </main>
  );
}

/** Three panes under a session bar: the workspace. */
export function WorkspaceSkeleton() {
  return (
    <main aria-busy="true" aria-label="Loading workspace" className="flex h-[calc(100vh-48px)] flex-col">
      <Skeleton className="h-12 w-full rounded-none" />
      <div className="grid min-h-0 flex-1 grid-cols-[28%_1fr_28%]">
        <Skeleton className="h-full w-full rounded-none border-r border-border" />
        <Skeleton className="h-full w-full rounded-none" />
        <Skeleton className="h-full w-full rounded-none border-l border-border" />
      </div>
    </main>
  );
}
