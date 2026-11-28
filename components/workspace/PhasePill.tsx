import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { SessionDto } from "@/lib/session/queries";

type Phase = SessionDto["phase"];

const NEUTRAL = "border-border/80 bg-surface-2/60 text-muted-foreground";
const EMERALD = "border-pass/30 bg-pass/10 text-pass";
const AMBER = "border-warn/30 bg-warn/10 text-warn-ink";
const INDIGO = "border-primary/30 bg-primary/10 text-primary";
const RED = "border-fail/30 bg-fail/10 text-fail";

const PHASES: Record<Phase, { label: string; className: string; pulse?: boolean }> = {
  not_started: { label: "Not started", className: NEUTRAL },
  generating: { label: "Generating", className: NEUTRAL, pulse: true },
  tests_passing: { label: "Tests passing", className: EMERALD },
  bug_injected: { label: "Bug injected", className: AMBER, pulse: true },
  debugging: { label: "Debugging", className: AMBER, pulse: true },
  submitted: { label: "Submitted", className: INDIGO },
  expired: { label: "Expired", className: RED },
};

export function phaseLabel(phase: Phase): string {
  return PHASES[phase].label;
}

export function PhasePill({ phase }: { phase: Phase }) {
  const config = PHASES[phase];
  return (
    <Badge
      variant="outline"
      className={cn(
        "gap-2 rounded-full px-2.5 py-0.5 text-xs font-medium shadow-2xs transition-all",
        config.className,
      )}
    >
      <span className="relative flex h-2 w-2">
        {config.pulse && (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-75" />
        )}
        <span className="relative inline-flex h-2 w-2 rounded-full bg-current" />
      </span>
      {config.label}
    </Badge>
  );
}
