"use client";

import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import {
  budgetPercent,
  budgetTone,
} from "@/lib/session/display";
import { compactLine } from "@/lib/tokens/meter";
import { useWorkspaceStore } from "./workspace-store";

const INDICATOR = {
  neutral: "bg-foreground/60",
  amber: "bg-amber-500",
  red: "bg-red-500",
} as const;

/** The compact mirror of the token meter in the session bar: "4,210 / 12,000". */
export function TokenBudgetStrip({ budget }: { budget: number }) {
  const used = useWorkspaceStore((state) => state.tokensUsed);
  const tone = budgetTone(used, budget);
  return (
    <div className="flex flex-col gap-1" aria-label="Token budget">
      <span
        className={cn(
          "font-mono text-xs tabular-nums text-muted-foreground",
          tone === "amber" && "text-amber-600 dark:text-amber-400",
          tone === "red" && "text-red-600 dark:text-red-400",
        )}
      >
        {compactLine(used, budget)}
      </span>
      <Progress
        value={budgetPercent(used, budget)}
        className="h-1"
        indicatorClassName={INDICATOR[tone]}
      />
    </div>
  );
}
