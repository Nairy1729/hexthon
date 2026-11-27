"use client";

import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Info, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { markBudgetWarning } from "@/app/actions/tokens";
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { pendingWarnings, type TokenStats } from "@/lib/tokens/ledger";
import { budgetWarning, type BudgetWarning } from "@/lib/tokens/meter";
import { tokensKey } from "./useTokenStats";

const TONE_CLASS = {
  neutral: "",
  amber: "border-amber-500/50 text-amber-700 dark:text-amber-400",
  red: "",
} as const;

/**
 * Inline, dismissible alerts for the 50, 75 and 90 percent thresholds. The
 * server records each threshold once (an integrity event), so a reload never
 * shows one again; an alert that is already on screen stays until dismissed.
 */
export function BudgetAlerts({ sessionId, stats }: { sessionId: string; stats: TokenStats }) {
  const queryClient = useQueryClient();
  const [visible, setVisible] = useState<BudgetWarning[]>([]);
  const inFlight = useRef<Set<number>>(new Set());

  const pending = pendingWarnings(stats.pct, stats.warningsSent);
  const pendingKey = pending.join(",");

  useEffect(() => {
    if (pendingKey === "") return;
    const thresholds = pendingKey.split(",").map(Number);
    for (const threshold of thresholds) {
      if (threshold !== 50 && threshold !== 75 && threshold !== 90) continue;
      if (inFlight.current.has(threshold)) continue;
      inFlight.current.add(threshold);
      void markBudgetWarning(sessionId, threshold)
        .then(async (result) => {
          if (!result.ok) {
            // Not recorded: allow the next stats refresh to try again.
            inFlight.current.delete(threshold);
            return;
          }
          // recorded === false means another tab already showed it; skip the alert.
          if (result.recorded) {
            setVisible((current) =>
              current.some((item) => item.threshold === threshold)
                ? current
                : [...current, budgetWarning(threshold, stats)],
            );
          }
          await queryClient.invalidateQueries({ queryKey: tokensKey(sessionId) });
        })
        .catch(() => {
          inFlight.current.delete(threshold);
        });
    }
    // `stats` is read only to word the message at the moment of the crossing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingKey, sessionId, queryClient]);

  if (visible.length === 0) return null;

  // Highest first: the 90% alert matters more than the 50% one beside it.
  const sorted = [...visible].sort((a, b) => b.threshold - a.threshold);
  return (
    <div className="flex flex-col gap-1.5" aria-live="polite">
      {sorted.map((alert) => (
        <Alert
          key={alert.threshold}
          variant={alert.tone === "red" ? "destructive" : "default"}
          className={cn(TONE_CLASS[alert.tone])}
        >
          {alert.tone === "neutral" ? <Info /> : <AlertTriangle />}
          <AlertDescription className={cn("text-xs", alert.tone !== "neutral" && "text-current")}>
            {alert.text}
          </AlertDescription>
          <AlertAction>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={`Dismiss the ${alert.threshold}% alert`}
              onClick={() =>
                setVisible((current) => current.filter((item) => item.threshold !== alert.threshold))
              }
            >
              <X />
            </Button>
          </AlertAction>
        </Alert>
      ))}
    </div>
  );
}
