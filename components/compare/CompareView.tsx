import { AlertTriangle } from "lucide-react";
import { ExportButton } from "@/components/evaluator/ExportButton";
import { LazyTokenChart } from "@/components/scorecard/LazyTokenChart";
import { TotalScore } from "@/components/scorecard/TotalScore";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { TONE_BAR, formatUsd, percentOf, toneForPercent } from "@/lib/scoring/display";
import { COMPONENT_LABELS } from "@/lib/scoring/types";
import { sharedYMax, type CompareColumn } from "@/lib/compare/build";
import { formatInt } from "@/lib/session/display";
import { cn } from "@/lib/utils";

const CRITERION_LABEL = {
  specificity: "Specificity",
  constraints: "Constraints",
  examples: "Examples",
  conciseness: "Conciseness",
} as const;

const CHIP_LABEL: Record<string, string> = {
  tab_blur: "Tab blurs",
  paste: "Pastes",
  budget_warning: "Budget warnings",
  hint_accepted: "Hints accepted",
};

function Section({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("flex flex-col gap-2 border-t border-border pt-3", className)}>
      <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-mono text-sm">{value}</dd>
    </div>
  );
}

function ColumnView({ column, yMax }: { column: CompareColumn; yMax: number }) {
  const { token } = column;
  const perTurn = token.perTurn ?? [];
  return (
    <article className="flex min-w-0 flex-col gap-3 border border-border p-3" aria-label={`${column.candidateName}, ${column.challengeTitle}`}>
      <header className="flex items-center gap-3">
        <TotalScore total={column.computedTotal} totalOverridden={column.total !== column.computedTotal ? column.total : null} graderMode={column.graderMode} size={64} />
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="truncate text-sm font-semibold" title={column.candidateName}>
            {column.candidateName}
          </h2>
          <p className="truncate text-xs text-muted-foreground" title={column.challengeTitle}>
            {column.challengeTitle}
          </p>
          <Badge variant="outline" className="w-fit">
            {column.language === "python" ? "Python" : "JavaScript"}
          </Badge>
        </div>
      </header>

      <Section title="Components">
        <ul className="flex flex-col gap-2">
          {column.components.map((component) => {
            const percent = percentOf(component.score, component.max);
            return (
              <li key={component.key} className="flex flex-col gap-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm">{COMPONENT_LABELS[component.key]}</span>
                  <span className="font-mono text-sm">
                    {component.score}
                    <span className="text-muted-foreground"> / {component.max}</span>
                  </span>
                </div>
                <Progress value={percent} className="h-1" indicatorClassName={TONE_BAR[toneForPercent(percent)]} aria-label={`${COMPONENT_LABELS[component.key]} ${component.score} of ${component.max}`} />
                <span className="font-mono text-xs text-muted-foreground">
                  {component.raw !== null && component.rawMax !== null ? `raw ${component.raw} / ${component.rawMax}` : "raw not recorded"}
                  {component.overridden ? ` · overridden from ${component.computed}` : ""}
                </span>
              </li>
            );
          })}
        </ul>
      </Section>

      <Section title="Criteria and evidence">
        <div className="flex flex-col gap-3">
          {column.components.map((component) => (
            <div key={component.key} className="flex flex-col gap-1">
              <h4 className="text-xs font-medium">{COMPONENT_LABELS[component.key]}</h4>
              {component.criteria.length === 0 ? (
                <p className="text-xs text-muted-foreground">No criteria were scored for this component.</p>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {component.criteria.map((criterion) => (
                    <li key={criterion.label} className="flex flex-col gap-0.5">
                      <div className="flex items-baseline justify-between gap-2 text-sm">
                        <span>{criterion.label}</span>
                        <span className="font-mono text-xs">
                          {criterion.points} / {criterion.max}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">{criterion.evidence}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </Section>

      <Section title="Tokens">
        <dl className="flex flex-col gap-1">
          <Figure label="Used" value={`${formatInt(token.used)} of ${formatInt(token.budget)}`} />
          <Figure label="Saved, net" value={formatInt(token.saved)} />
          <Figure label="Savings" value={`${token.savingsPct.toFixed(1)}%`} />
          <Figure label="Cost (estimated)" value={formatUsd(token.costUsd)} />
          <Figure label="Prompts" value={formatInt(token.turns)} />
        </dl>
        {perTurn.length > 0 ? (
          <LazyTokenChart perTurn={perTurn} yMax={yMax} height={140} />
        ) : (
          <p className="border border-border px-2 py-2 text-xs text-muted-foreground">No per-turn token counts for this session.</p>
        )}
      </Section>

      <Section title="Defect">
        <p className="flex items-center gap-2 text-sm">
          {column.defect === "none" ? (
            <span className="text-muted-foreground">No defect was injected.</span>
          ) : column.defect === "fixed" ? (
            <span className="text-pass">Defect fixed.</span>
          ) : (
            <span className="flex items-center gap-1 text-fail">
              <AlertTriangle className="size-3.5" />
              Defect not fixed.
            </span>
          )}
        </p>
      </Section>

      <Section title="Integrity">
        <ul className="flex flex-wrap gap-1.5">
          {column.integrity.map((chip) => (
            <li key={chip.type}>
              <Badge variant="outline" className={cn("font-mono", chip.count > 0 && chip.type !== "hint_accepted" && "border-warn/40 text-warn-ink")}>
                {CHIP_LABEL[chip.type] ?? chip.type} {chip.count}
              </Badge>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="First prompt">
        {column.firstPrompt ? (
          <>
            <p className="max-h-60 overflow-y-auto border border-border p-2 text-sm break-words whitespace-pre-wrap">{column.firstPrompt.text}</p>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
              {(Object.keys(CRITERION_LABEL) as Array<keyof typeof CRITERION_LABEL>).map((key) => (
                <Figure key={key} label={CRITERION_LABEL[key]} value={`${column.firstPrompt?.heuristic[key]} / 5`} />
              ))}
            </dl>
            <p className="font-mono text-xs text-muted-foreground">
              {formatInt(column.firstPrompt.tokens)} tokens · heuristic scores
            </p>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">No prompts sent; the solution was written manually.</p>
        )}
      </Section>
    </article>
  );
}

/** Two or three candidates side by side. Every per-turn chart shares one y scale. */
export function CompareView({ columns }: { columns: CompareColumn[] }) {
  const yMax = sharedYMax(columns);
  const ids = columns.map((column) => column.sessionId).join(",");
  return (
    <div className="flex flex-col gap-3 px-4 py-4">
      <div className="flex items-center justify-between gap-2">
        <p className="font-mono text-xs text-muted-foreground">
          {columns.length} sessions · per-turn charts share a 0 to {formatInt(yMax)} token scale
        </p>
        <ExportButton url={`/api/export/sessions.xlsx?ids=${ids}`} label="Export comparison .xlsx" />
      </div>
      <div className={cn("grid items-start gap-4", columns.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
        {columns.map((column) => (
          <ColumnView key={column.sessionId} column={column} yMax={yMax} />
        ))}
      </div>
    </div>
  );
}
