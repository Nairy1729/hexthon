"use client";

import { cn } from "@/lib/utils";
import {
  budgetPercent,
  budgetTone,
} from "@/lib/session/display";
import { compactLine } from "@/lib/tokens/meter";
import { useWorkspaceStore } from "./workspace-store";
import { Zap } from "lucide-react";

/** Sleek modern pill token meter in the session bar */
export function TokenBudgetStrip({ budget }: { budget: number }) {
  const used = useWorkspaceStore((state) => state.tokensUsed);
  const tone = budgetTone(used, budget);
  const pct = budgetPercent(used, budget);

  return (
    <div
      className={cn(
        "flex items-center gap-2.5 rounded-lg border border-border/80 bg-surface-2/70 px-2.5 py-1 shadow-2xs transition-all",
        tone === "amber" && "border-warn/40 bg-warn/5",
        tone === "red" && "border-fail/40 bg-fail/5",
      )}
      aria-label="Token budget"
    >
      <Zap
        className={cn(
          "size-3.5 text-muted-foreground",
          tone === "amber" && "text-warn-ink",
          tone === "red" && "text-fail",
        )}
      />
      <div className="flex flex-col gap-0.5">
        <span
          className={cn(
            "font-mono text-[11px] font-medium tabular-nums text-muted-foreground",
            tone === "amber" && "text-warn-ink font-semibold",
            tone === "red" && "text-fail font-semibold",
          )}
        >
          {compactLine(used, budget)}
        </span>
        <div className="h-1 w-20 overflow-hidden rounded-full bg-border/80">
          <div
            className={cn(
              "h-full transition-all duration-300 rounded-full",
              tone === "amber" ? "bg-warn" : tone === "red" ? "bg-fail" : "bg-primary",
            )}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    </div>
  );
}
