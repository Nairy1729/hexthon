import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { SessionDto } from "@/lib/session/queries";

type Phase = SessionDto["phase"];

const NEUTRAL = "border-border text-muted-foreground";
const EMERALD =
  "border-pass/30 bg-pass/10 text-pass";
const AMBER =
  "border-warn/30 bg-warn/10 text-warn-ink";
const INDIGO =
  "border-info/30 bg-info/10 text-info";
const RED = "border-fail/30 bg-fail/10 text-fail";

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
