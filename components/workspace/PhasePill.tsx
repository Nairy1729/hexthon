import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { SessionDto } from "@/lib/session/queries";

type Phase = SessionDto["phase"];

const NEUTRAL = "border-border text-muted-foreground";
const EMERALD =
  "border-emerald-600/30 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400";
const AMBER =
  "border-amber-600/30 bg-amber-600/10 text-amber-700 dark:text-amber-400";
const INDIGO =
  "border-indigo-600/30 bg-indigo-600/10 text-indigo-700 dark:text-indigo-400";
const RED = "border-red-600/30 bg-red-600/10 text-red-700 dark:text-red-400";

const PHASES: Record<Phase, { label: string; className: string }> = {
  not_started: { label: "Not started", className: NEUTRAL },
  generating: { label: "Generating", className: NEUTRAL },
  tests_passing: { label: "Tests passing", className: EMERALD },
  bug_injected: { label: "Bug injected", className: AMBER },
  debugging: { label: "Debugging", className: AMBER },
  submitted: { label: "Submitted", className: INDIGO },
  expired: { label: "Expired", className: RED },
};

export function phaseLabel(phase: Phase): string {
  return PHASES[phase].label;
}

export function PhasePill({ phase }: { phase: Phase }) {
  const config = PHASES[phase];
  return (
    <Badge variant="outline" className={cn("gap-1.5", config.className)}>
      <span className="size-1.5 bg-current" aria-hidden="true" />
      {config.label}
    </Badge>
  );
}
