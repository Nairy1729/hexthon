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
  amber: "bg-warn",
  red: "bg-fail",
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
          tone === "amber" && "text-warn-ink",
          tone === "red" && "text-fail",
        )}
      >
        {compactLine(used, budget)}
      </span>
      <Progress
        value={budgetPercent(used, budget)}
        aria-label={`${budgetPercent(used, budget)}% of the token budget used`}
        className="h-1"
        indicatorClassName={INDICATOR[tone]}
      />
    </div>
  );
}
