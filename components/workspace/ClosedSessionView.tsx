import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ScorecardLink } from "@/components/scorecard/ScorecardLink";
import { defectFixedLabel } from "@/lib/session/debug-summary";
import { formatInt } from "@/lib/session/display";
import type { SessionSummary } from "@/lib/session/queries";
import { formatDurationSec } from "@/lib/session/summary";
import { AssistantMessage, CandidateMessage } from "./AssistantMessage";
import { ReadOnlyCode } from "./ReadOnlyCode";

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5 px-3 py-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-mono text-sm">{value}</dd>
    </div>
  );
}

/**
 * The view of a session that is over, whether submitted or out of time. It
 * replaces the workspace: a summary, the final code read-only, and the
 * assistant transcript collapsed.
 */
export function ClosedSessionView({
  sessionId,
  phase,
  candidateName,
  language,
  code,
  summary,
}: {
  sessionId: string;
  phase: "submitted" | "expired";
  candidateName: string;
  language: "python" | "javascript";
  code: string;
  summary: SessionSummary;
}) {
  const submitted = phase === "submitted";
  const { turns, runs, bestRun } = summary;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6">
      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">
            {submitted ? "Session submitted" : "Time expired"}
          </CardTitle>
          <CardDescription>
            {submitted
              ? `${candidateName} submitted this session. The editor and assistant are closed.`
              : `The time limit for ${candidateName} ran out. The editor and assistant are closed.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <dl className="grid grid-cols-2 divide-x divide-y divide-border border border-border sm:grid-cols-6 sm:divide-y-0">
            <Stat label="Time used" value={formatDurationSec(summary.timeUsedSec)} />
            <Stat label="Prompts" value={formatInt(turns.length)} />
            <Stat label="Runs" value={formatInt(runs.length)} />
            <Stat
              label="Best run"
              value={bestRun ? `${bestRun.passedCount}/${bestRun.totalCount}` : "none"}
            />
            <Stat label="Defect fixed" value={defectFixedLabel(summary.debug)} />
            <Stat
              label="Tokens"
              value={`${formatInt(summary.tokensUsed)} / ${formatInt(summary.tokenBudget)}`}
            />
          </dl>
          <ScorecardLink sessionId={sessionId} />
          <Button asChild variant="outline" size="sm" className="w-fit">
            <Link href="/candidate">Back to challenges</Link>
          </Button>
        </CardContent>
      </Card>

      <Card className="gap-0 py-0 shadow-sm">
        <CardHeader className="border-b border-border px-3 py-2">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-sm">Final code</CardTitle>
            <span className="font-mono text-xs text-muted-foreground">
              {language === "python" ? "solution.py" : "solution.js"} · read-only
            </span>
          </div>
        </CardHeader>
        <div className="h-[360px]">
          <ReadOnlyCode code={code} language={language} />
        </div>
      </Card>

      <Card className="gap-0 py-0 shadow-sm">
        <Accordion type="single" collapsible>
          <AccordionItem value="transcript" className="border-b-0">
            <AccordionTrigger className="px-3">
              Assistant transcript
              <span className="ml-2 font-mono text-xs font-normal text-muted-foreground">
                {turns.length} {turns.length === 1 ? "turn" : "turns"}
              </span>
            </AccordionTrigger>
            <AccordionContent className="px-3">
              {turns.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No prompts were sent in this session.
                </p>
              ) : (
                <div className="flex flex-col gap-4">
                  {turns.map((turn) => (
                    <div key={turn.id} className="flex flex-col gap-3">
                      <CandidateMessage prompt={turn.prompt} />
                      <AssistantMessage
                        responseText={turn.responseText}
                        language={language}
                        streaming={false}
                        applied={false}
                        showManualEditsNote={false}
                        tokens={turn.promptTokens + turn.completionTokens}
                        onApply={null}
                        codeHidden={turn.locked && turn.codeHidden}
                      />
                    </div>
                  ))}
                </div>
              )}
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </Card>
    </div>
  );
}
