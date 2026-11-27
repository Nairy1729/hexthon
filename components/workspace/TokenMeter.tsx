"use client";

import { AlertCircle, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { budgetTone } from "@/lib/session/display";
import { METER_TICKS, meterLine, paceLine, savingsLine } from "@/lib/tokens/meter";
import { cn } from "@/lib/utils";
import { BudgetAlerts } from "./BudgetAlerts";
import { OptimizerPopover } from "./OptimizerPopover";
import { SavingsPopover } from "./SavingsPopover";
import { TokenSparkline } from "./TokenSparkline";
import { useTokenStats } from "./useTokenStats";

const INDICATOR = {
  neutral: "bg-foreground/60",
  amber: "bg-amber-500",
  red: "bg-red-500",
} as const;

/** The candidate-facing meter in the assistant header. `isAdmin` adds the Optimizer toggle. */
export function TokenMeter({ sessionId, isAdmin }: { sessionId: string; isAdmin: boolean }) {
  const query = useTokenStats(sessionId);
  const stats = query.data;

  return (
    <section className="flex flex-col gap-2 border-b border-border px-3 py-2" aria-label="Token meter">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold">Tokens</h3>
        {stats ? (
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            {meterLine(stats)}
          </span>
        ) : null}
      </div>

      {query.isPending ? (
        <div className="flex flex-col gap-2" aria-busy="true">
          <Skeleton className="h-1.5 w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      ) : query.isError ? (
        <div className="flex items-center justify-between gap-2 text-xs text-destructive">
          <span className="flex items-center gap-1.5">
            <AlertCircle className="size-3.5" />
            {query.error.message}
          </span>
          <Button type="button" size="xs" variant="outline" onClick={() => void query.refetch()}>
            Retry
          </Button>
        </div>
      ) : stats ? (
        <>
          <div className="relative">
            <Progress
              value={Math.min(100, stats.pct)}
              className="h-1.5"
              aria-label={`${Math.round(stats.pct)}% of the token budget used`}
              indicatorClassName={INDICATOR[budgetTone(stats.used, stats.budget)]}
            />
            {METER_TICKS.map((tick) => (
              <span
                key={tick}
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 w-px bg-foreground/30"
                style={{ left: `${tick}%` }}
              />
            ))}
          </div>

          <TokenSparkline perTurn={stats.perTurn} />

          <div className="flex items-center justify-between gap-2">
            <span
              className={cn(
                "min-w-0 truncate font-mono text-xs tabular-nums",
                stats.savedNet > 0 ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {savingsLine(stats)}
            </span>
            <SavingsPopover stats={stats} />
          </div>

          {paceLine(stats.pace) ? (
            <p className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
              <Clock className="mt-0.5 size-3.5 shrink-0" />
              <span className="font-mono">{paceLine(stats.pace)}</span>
            </p>
          ) : null}

          <BudgetAlerts sessionId={sessionId} stats={stats} />
        </>
      ) : null}

      {isAdmin ? (
        <div className="flex justify-end">
          <OptimizerPopover />
        </div>
      ) : null}
    </section>
  );
}
