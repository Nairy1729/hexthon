import { Badge } from "@/components/ui/badge";
import type { TracePhase } from "@/lib/landing/timeline";
import { cn } from "@/lib/utils";

const PHASES: Record<TracePhase, { label: string; className: string }> = {
  generating: { label: "Generating", className: "border-border text-muted-foreground" },
  tests_passing: { label: "Tests passing", className: "border-pass/30 bg-pass/10 text-pass" },
  bug_injected: { label: "Bug injected", className: "border-warn/30 bg-warn/10 text-warn-ink" },
  debugging: { label: "Debugging", className: "border-warn/30 bg-warn/10 text-warn-ink" },
  submitted: { label: "Submitted", className: "border-info/30 bg-info/10 text-info" },
};

/** A plain-props copy of the workspace PhasePill, limited to the phases the replay passes through. */
export function TracePhasePill({ phase }: { phase: TracePhase }) {
  const config = PHASES[phase];
  return (
    <Badge variant="outline" className={cn("gap-1.5", config.className)}>
      <span className="size-1.5 bg-current" aria-hidden="true" />
      {config.label}
    </Badge>
  );
}
