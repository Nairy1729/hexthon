import { Progress } from "@/components/ui/progress";

/** The token meter of the workspace, as plain props: used over budget and a bar. */
export function TraceTokenMeter({ used, budget }: { used: number; budget: number }) {
  const percent = budget > 0 ? Math.min(100, (used / budget) * 100) : 0;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-semibold">Tokens</span>
        <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
          {used.toLocaleString("en-US")} / {budget.toLocaleString("en-US")}
        </span>
      </div>
      <Progress value={percent} className="h-1.5" indicatorClassName="bg-foreground/60" aria-label={`${Math.round(percent)}% of the token budget used`} />
    </div>
  );
}
