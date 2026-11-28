import { AlertTriangle } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";
import { Timeline } from "@/components/timeline/Timeline";
import { formatUtc } from "@/lib/scoring/display";
import type { ScorecardView } from "@/lib/scoring/view";
import { ComponentBars } from "./ComponentBars";
import { ContextBreakdown } from "./ContextBreakdown";
import { DefectCard } from "./DefectCard";
import { EvaluatorNote } from "./EvaluatorNote";
import { HiddenTestsTable } from "./HiddenTestsTable";
import { IntegrityLog } from "./IntegrityLog";
import { RecomputeButton } from "./RecomputeButton";
import { ScorecardActions } from "./ScorecardActions";
import { ScorecardHeader } from "./ScorecardHeader";
import { TokenEfficiencyCard } from "./TokenEfficiencyCard";
import { TotalScore } from "./TotalScore";
import { TranscriptSection } from "./TranscriptSection";
import { CandidateRadar } from "@/components/charts/CandidateRadar";
import { AiBriefingCard } from "./AiBriefingCard";

/**
 * One scorecard, for either audience. The candidate's copy was redacted when
 * the view was built, and has no evaluator sections to render.
 */
export function ScorecardContent({
  view,
  share,
}: {
  view: ScorecardView;
  /** The evaluator's share-link state; omitted for a candidate and for a share link itself. */
  share?: { active: boolean; expiresAt: string | null };
}) {
  const { scorecard, header, evaluator } = view;
  const warning = scorecard.breakdown.meta.warning;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-4">
      <div className="flex items-start justify-between gap-3 print:block">
        <div className="min-w-0 flex-1">
          <ScorecardHeader header={header} />
        </div>
        <ScorecardActions sessionId={view.sessionId} evaluator={Boolean(evaluator)} share={share} />
      </div>

      {warning ? (
        <Alert>
          <AlertTriangle />
          <AlertTitle>Default rubric weights used</AlertTitle>
          <AlertDescription>{warning}</AlertDescription>
        </Alert>
      ) : null}

      <section aria-label="Score" className="glass-card glow-card grid overflow-hidden rounded-xl border border-border/80 shadow-md md:grid-cols-[180px_1fr] lg:grid-cols-[180px_1fr_190px]">
        <div className="flex items-center justify-center border-b border-border px-3 py-4 md:border-r md:border-b-0">
          <TotalScore total={scorecard.total} totalOverridden={evaluator ? scorecard.totalOverridden : null} graderMode={scorecard.graderMode} />
        </div>
        <ComponentBars
          components={scorecard.breakdown.components}
          overrides={evaluator ? scorecard.overrides : []}
          overridable={evaluator ? { sessionId: view.sessionId } : undefined}
        />
        <div className="hidden items-center justify-center border-t border-border px-2 py-2 lg:flex lg:border-t-0 lg:border-l">
          <CandidateRadar components={scorecard.breakdown.components} size={150} />
        </div>
      </section>

      <TokenEfficiencyCard tokens={scorecard.tokenEfficiency} />
      {evaluator ? <ContextBreakdown perTurn={scorecard.tokenEfficiency.perTurn ?? []} /> : null}

      <Separator />

      <section aria-labelledby="timeline" className="flex flex-col gap-2 print:break-before-page">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="timeline" className="text-sm font-medium">
            Timeline
          </h2>
          <span className="font-mono text-xs text-muted-foreground">
            {view.timeline.length} entries, newest first
          </span>
        </div>
        {view.timeline.length === 0 ? (
          <p className="border border-border px-3 py-3 text-sm text-muted-foreground">
            This session recorded no prompts, runs, or phase changes.
          </p>
        ) : (
          <Timeline entries={view.timeline} />
        )}
      </section>

      {evaluator ? (
        <div className="flex flex-col gap-4 print:break-before-page">
          <Separator />
          {evaluator.defect ? <DefectCard defect={evaluator.defect} language={header.language} /> : null}
          <HiddenTestsTable details={evaluator.hiddenDetails} />
          <IntegrityLog integrity={evaluator.integrity} />
          <TranscriptSection turns={evaluator.transcript} language={header.language} />
          <Separator />
          <AiBriefingCard sessionId={view.sessionId} />
          <Separator />
          <EvaluatorNote sessionId={view.sessionId} initial={evaluator.note} />
          <div className="flex items-center justify-between gap-2">
            <p className="font-mono text-xs text-muted-foreground">
              Score version {scorecard.version}
              {scorecard.computedAt ? ` · computed ${formatUtc(scorecard.computedAt)}` : ""}
            </p>
            <RecomputeButton sessionId={view.sessionId} version={scorecard.version} />
          </div>
        </div>
      ) : null}
    </div>
  );
}