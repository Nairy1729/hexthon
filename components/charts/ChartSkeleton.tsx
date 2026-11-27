import { Skeleton } from "@/components/ui/skeleton";

export type SkeletonShape = "bars" | "scatter";

const BAR_HEIGHTS = [45, 70, 55, 85, 40, 65, 75, 50];
const DOTS: Array<[number, number]> = [
  [14, 62], [22, 38], [31, 70], [38, 24], [46, 52], [55, 34], [61, 66], [70, 20], [78, 46], [86, 30],
];

/** A placeholder that mirrors the chart shape and fills the reserved body, so nothing shifts when the chart arrives. */
export function ChartSkeleton({ shape }: { shape: SkeletonShape }) {
  if (shape === "scatter") {
    return (
      <div className="relative size-full" aria-hidden>
        <Skeleton className="absolute top-2 bottom-8 left-9 w-px rounded-none" />
        <Skeleton className="absolute right-0 bottom-8 left-9 h-px rounded-none" />
        {DOTS.map(([x, y]) => (
          <Skeleton key={`${x}-${y}`} className="absolute size-2.5 rounded-full" style={{ left: `${x}%`, top: `${y}%` }} />
        ))}
      </div>
    );
  }
  return (
    <div className="flex size-full flex-col gap-2 pl-9" aria-hidden>
      <div className="flex min-h-0 flex-1 items-end gap-2 border-b border-border">
        {BAR_HEIGHTS.map((height, index) => (
          <Skeleton key={index} className="flex-1 rounded-sm" style={{ height: `${height}%` }} />
        ))}
      </div>
      <Skeleton className="h-3 w-full" />
    </div>
  );
}
