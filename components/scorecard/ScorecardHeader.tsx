import { Badge } from "@/components/ui/badge";
import { PHASE_REACHED_LABEL, formatUtc } from "@/lib/scoring/display";
import type { ScorecardHeader as Header } from "@/lib/scoring/view";
import { formatDurationSec } from "@/lib/session/summary";

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5 px-3 py-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-mono text-sm">{value}</dd>
    </div>
  );
}

export function ScorecardHeader({ header }: { header: Header }) {
  return (
    <header className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex size-8 items-center justify-center rounded-full bg-primary/15 font-mono text-xs font-bold text-primary">
          {header.candidateName
            .split(" ")
            .map((n) => n[0])
            .join("")
            .slice(0, 2)}
        </div>
        <h1 className="text-lg font-bold tracking-tight text-foreground">{header.candidateName}</h1>
        <Badge variant="outline" className="font-mono text-xs font-semibold">
          {header.language === "python" ? "Python" : "JavaScript"}
        </Badge>
        <Badge variant="secondary" className="capitalize text-xs font-medium">
          {header.difficulty}
        </Badge>
        {header.closedAs === "expired" ? (
          <Badge variant="outline" className="border-warn/40 text-warn-ink font-mono text-xs">
            Time expired
          </Badge>
        ) : null}
      </div>
      <p className="text-sm text-muted-foreground">{header.challengeTitle}</p>
      <dl className="grid grid-cols-2 divide-x divide-border/70 rounded-xl border border-border/80 bg-card/60 shadow-2xs backdrop-blur-xs sm:grid-cols-3">
        <Meta label="Phase reached" value={PHASE_REACHED_LABEL[header.phaseReached]} />
        <Meta label="Time used" value={formatDurationSec(header.timeUsedSec)} />
        <Meta
          label={header.closedAs === "expired" ? "Closed" : "Submitted"}
          value={header.submittedAt ? formatUtc(header.submittedAt) : "at the deadline"}
        />
      </dl>
    </header>
  );
}