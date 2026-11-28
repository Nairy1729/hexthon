import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import type { SessionDto } from "@/lib/session/queries";
import { AutosaveIndicator } from "./AutosaveIndicator";
import { Countdown } from "./Countdown";
import { PhasePill } from "./PhasePill";
import { TokenBudgetStrip } from "./TokenBudgetStrip";

export function SessionBar({
  title,
  difficulty,
  phase,
  deadlineAt,
  tokenBudget,
  interactive,
  onExpire,
  onFlushSoon,
  actions,
}: {
  title: string;
  difficulty: "easy" | "medium" | "hard";
  phase: SessionDto["phase"];
  deadlineAt: string | null;
  tokenBudget: number;
  /** False when the session is closed: no timer or autosave state. */
  interactive: boolean;
  /** Called once when the countdown reaches 0. */
  onExpire?: () => void;
  /** Called once when 3 seconds or less remain. */
  onFlushSoon?: () => void;
  /** Buttons to the right of the token strip (History, Submit). */
  actions?: ReactNode;
}) {
  return (
    <div className="sticky top-0 z-20 grid h-13 grid-cols-[1fr_auto_1fr] items-center gap-4 border-b border-border/80 bg-background/80 px-4 shadow-2xs backdrop-blur-md">
      <div className="flex min-w-0 items-center gap-2">
        <h1 className="truncate text-sm font-semibold tracking-tight">{title}</h1>
        <Badge variant="outline" className="capitalize">
          {difficulty}
        </Badge>
      </div>
      <PhasePill phase={phase} />
      <div className="flex items-center justify-end gap-4">
        {interactive ? (
          <>
            <Countdown deadlineAt={deadlineAt} onExpire={onExpire} onFlushSoon={onFlushSoon} />
            <AutosaveIndicator />
          </>
        ) : null}
        <TokenBudgetStrip budget={tokenBudget} />
        {interactive ? actions : null}
      </div>
    </div>
  );
}
