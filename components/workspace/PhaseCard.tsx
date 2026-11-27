import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Shown above the editor once every test passes (phase `tests_passing`). The
 * editor and assistant stay usable. "Continue" injects a defect into the
 * candidate's own code; "Submit without debugging" opens the submit dialog.
 */
export function PhaseCard({
  testCount,
  injecting,
  error,
  onContinue,
  onSubmitWithoutDebugging,
}: {
  testCount: number;
  injecting: boolean;
  error: string | null;
  onContinue: () => void;
  onSubmitWithoutDebugging: () => void;
}) {
  return (
    <div
      role="status"
      className="flex shrink-0 flex-col gap-2 border-b border-emerald-600/30 bg-emerald-600/10 px-3 py-2"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2">
          <CheckCircle2
            className="mt-0.5 size-4 shrink-0 text-emerald-700 dark:text-emerald-400"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
              All <span className="font-mono">{testCount}</span> tests pass
            </p>
            <p className="text-xs text-muted-foreground">
              Your solution is correct. The next phase introduces a defect into your code for
              you to find and fix. Submitting now skips the debugging phase; the Debug Test
              Cases component will score 0.
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={injecting}
            onClick={onSubmitWithoutDebugging}
          >
            Submit without debugging
          </Button>
          <Button type="button" size="sm" disabled={injecting} onClick={onContinue}>
            {injecting ? <Loader2 className="animate-spin" /> : null}
            {injecting ? "Injecting defect…" : "Continue to debugging phase"}
          </Button>
        </div>
      </div>
      {error ? (
        <p
          role="alert"
          className="flex items-center gap-1.5 text-xs text-red-700 dark:text-red-400"
        >
          <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      ) : null}
    </div>
  );
}
