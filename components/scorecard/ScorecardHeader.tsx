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
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-base font-semibold tracking-tight">{header.candidateName}</h1>
        <Badge variant="outline">{header.language === "python" ? "Python" : "JavaScript"}</Badge>
        <Badge variant="secondary">{header.difficulty}</Badge>
        {header.closedAs === "expired" ? <Badge variant="outline">Time expired</Badge> : null}
      </div>
      <p className="text-sm text-muted-foreground">{header.challengeTitle}</p>
      <dl className="grid grid-cols-2 divide-x divide-border border border-border sm:grid-cols-3">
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