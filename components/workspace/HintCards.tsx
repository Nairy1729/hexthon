"use client";

import { AlertTriangle, Info, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Hint } from "@/lib/tokens/hints";
import { int } from "@/lib/tokens/meter";
import { cn } from "@/lib/utils";

/** Up to three pre-send hints above Send. A hint with a fix has a Trim button. */
export function HintCards({
  hints,
  trimming,
  trimError,
  onTrim,
}: {
  hints: Hint[];
  /** Code of the hint whose Trim is being recorded. */
  trimming: string | null;
  trimError: string | null;
  onTrim: (hint: Hint) => void;
}) {
  if (hints.length === 0 && !trimError) return null;
  return (
    <ul className="flex flex-col gap-1.5" aria-label="Efficiency hints">
      {hints.map((hint) => (
        <li
          key={hint.code}
          className={cn(
            "flex items-start gap-2 rounded-lg border border-border bg-card px-2 py-1.5 text-xs",
            hint.severity === "warn" && "border-amber-500/50",
          )}
        >
          {hint.severity === "warn" ? (
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
          ) : (
            <Info className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-medium">{hint.title}</span>
              {hint.estimatedWaste > 0 ? (
                <span className="shrink-0 font-mono text-muted-foreground">
                  ~{int(hint.estimatedWaste)} tokens
                </span>
              ) : null}
            </div>
            <span className="text-muted-foreground">{hint.detail}</span>
          </div>
          {hint.fix ? (
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={trimming !== null}
              aria-label={`Trim ${hint.fix.removedTokens} tokens: ${hint.title}`}
              onClick={() => onTrim(hint)}
            >
              {trimming === hint.code ? <Loader2 className="animate-spin" /> : null}
              Trim
            </Button>
          ) : null}
        </li>
      ))}
      {trimError ? (
        <li className="text-xs text-destructive" role="alert">
          {trimError}
        </li>
      ) : null}
    </ul>
  );
}
