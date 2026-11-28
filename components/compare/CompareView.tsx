import { AlertTriangle } from "lucide-react";
import type { ReactNode } from "react";
import { ExportButton } from "@/components/evaluator/ExportButton";
import { TotalScore } from "@/components/scorecard/TotalScore";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { TONE_BAR, formatUsd, percentOf, toneForPercent } from "@/lib/scoring/display";
import { COMPONENT_LABELS } from "@/lib/scoring/types";
import { sharedYMax, type CompareColumn, type CompareComponent } from "@/lib/compare/build";
import { formatInt } from "@/lib/session/display";
import { cn } from "@/lib/utils";
import { CompareTurnChart } from "./CompareTurnChart";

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

const LABEL_WIDTH = "10rem";
const COLUMN_MIN = "18rem";

/** One aligned row: a sticky label cell, then one cell per candidate. */
function Row({ label, count, children }: { label: ReactNode; count: number; children: ReactNode }) {
  return (
    <div
      role="row"
      className="grid border-t border-border/70 first:border-t-0 hover:bg-muted/10 transition-colors"
      style={{ gridTemplateColumns: `${LABEL_WIDTH} repeat(${count}, minmax(${COLUMN_MIN}, 1fr))` }}
    >
      <div role="rowheader" className="sticky left-0 z-10 border-r border-border/70 bg-card/95 backdrop-blur-md p-3.5 text-xs font-semibold tracking-wide text-muted-foreground flex items-center">
        {label}
      </div>
      {children}
    </div>
  );
}

function Cell({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div role="cell" className={cn("min-w-0 border-r border-border/70 p-3.5 last:border-r-0", className)}>
      {children}
    </div>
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

function ComponentBar({ component }: { component: CompareComponent }) {
  const percent = percentOf(component.score, component.max);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-mono text-sm">
          {component.score}
          <span className="text-muted-foreground"> / {component.max}</span>
        </span>
        <span className="font-mono text-xs text-muted-foreground">
          {component.raw !== null && component.rawMax !== null ? `raw ${component.raw} / ${component.rawMax}` : "raw not recorded"}
        </span>
      </div>
      <Progress
        value={percent}
        className="h-1"
        indicatorClassName={TONE_BAR[toneForPercent(percent)]}
        aria-label={`${COMPONENT_LABELS[component.key]} ${component.score} of ${component.max}`}
      />
      {component.overridden ? <span className="font-mono text-xs text-muted-foreground">overridden from {component.computed}</span> : null}
    </div>
  );
}

function CriteriaList({ component }: { component: CompareComponent }) {
  if (component.criteria.length === 0) {
    return <p className="text-xs text-muted-foreground">No criteria were scored for this component.</p>;
  }
  return (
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
  );
}

/**
 * Two or three candidates as aligned rows. The label column sticks while the card
 * scrolls sideways below 1100px, and every per-turn chart shares one y scale.
 */
export function CompareView({ columns }: { columns: CompareColumn[] }) {
  const yMax = sharedYMax(columns);
  const ids = columns.map((column) => column.sessionId).join(",");
  const count = columns.length;
  const componentKeys = columns[0]?.components.map((component) => component.key) ?? [];

  return (
    <div className="flex flex-col gap-3 px-4 py-4">
      <div className="flex items-center justify-between gap-2">
        <p className="font-mono text-xs text-muted-foreground">
          {count} sessions · per-turn charts share a 0 to {formatInt(yMax)} token scale
        </p>
        <ExportButton url={`/api/export/sessions.xlsx?ids=${ids}`} label="Export comparison .xlsx" />
      </div>

      <div className="overflow-x-auto rounded-xl border border-border/70 bg-card/40 shadow-sm backdrop-blur-xs" data-testid="compare-scroll">
        <div role="table" aria-label="Candidate comparison" style={{ minWidth: `calc(${LABEL_WIDTH} + ${count} * ${COLUMN_MIN})` }}>
          <Row label="Candidate" count={count}>
            {columns.map((column) => (
              <Cell key={column.sessionId} className="flex items-center gap-3">
                <TotalScore
                  total={column.computedTotal}
                  totalOverridden={column.total !== column.computedTotal ? column.total : null}
                  graderMode={column.graderMode}
                  size={64}
                />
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
              </Cell>
            ))}
          </Row>

          {componentKeys.map((key) => (
            <Row key={key} label={COMPONENT_LABELS[key]} count={count}>
              {columns.map((column) => {
                const component = column.components.find((item) => item.key === key);
                return <Cell key={column.sessionId}>{component ? <ComponentBar component={component} /> : null}</Cell>;
              })}
            </Row>
          ))}

          {componentKeys.map((key) => (
            <Row key={`criteria-${key}`} label={`${COMPONENT_LABELS[key]}: criteria`} count={count}>
              {columns.map((column) => {
                const component = column.components.find((item) => item.key === key);
                return <Cell key={column.sessionId}>{component ? <CriteriaList component={component} /> : null}</Cell>;
              })}
            </Row>
          ))}

          <Row label="Tokens" count={count}>
            {columns.map((column) => (
              <Cell key={column.sessionId}>
                <dl className="flex flex-col gap-1">
                  <Figure label="Used" value={`${formatInt(column.token.used)} of ${formatInt(column.token.budget)}`} />
                  <Figure label="Saved, net" value={formatInt(column.token.saved)} />
                  <Figure label="Savings" value={`${column.token.savingsPct.toFixed(1)}%`} />
                  <Figure label="Cost (estimated)" value={formatUsd(column.token.costUsd)} />
                  <Figure label="Prompts" value={formatInt(column.token.turns)} />
                </dl>
              </Cell>
            ))}
          </Row>

          <Row label="Tokens per turn" count={count}>
            {columns.map((column) => {
              const perTurn = column.token.perTurn ?? [];
              return (
                <Cell key={column.sessionId}>
                  {perTurn.length > 0 ? (
                    <CompareTurnChart perTurn={perTurn} yMax={yMax} />
                  ) : (
                    <p className="border border-border px-2 py-2 text-xs text-muted-foreground">No per-turn token counts for this session.</p>
                  )}
                </Cell>
              );
            })}
          </Row>

          <Row label="Defect" count={count}>
            {columns.map((column) => (
              <Cell key={column.sessionId}>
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
              </Cell>
            ))}
          </Row>

          <Row label="Integrity" count={count}>
            {columns.map((column) => (
              <Cell key={column.sessionId}>
                <ul className="flex flex-wrap gap-1.5">
                  {column.integrity.map((chip) => (
                    <li key={chip.type}>
                      <Badge
                        variant="outline"
                        className={cn("font-mono", chip.count > 0 && chip.type !== "hint_accepted" && "border-warn/40 text-warn-ink")}
                      >
                        {CHIP_LABEL[chip.type] ?? chip.type} {chip.count}
                      </Badge>
                    </li>
                  ))}
                </ul>
              </Cell>
            ))}
          </Row>

          <Row label="First prompt" count={count}>
            {columns.map((column) => (
              <Cell key={column.sessionId}>
                {column.firstPrompt ? (
                  <div className="flex flex-col gap-2">
                    <p className="max-h-60 overflow-y-auto border border-border p-2 text-sm break-words whitespace-pre-wrap">
                      {column.firstPrompt.text}
                    </p>
                    <p className="font-mono text-xs text-muted-foreground">{formatInt(column.firstPrompt.tokens)} tokens</p>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No prompts sent; the solution was written manually.</p>
                )}
              </Cell>
            ))}
          </Row>

          <Row label="First prompt: heuristic" count={count}>
            {columns.map((column) => (
              <Cell key={column.sessionId}>
                {column.firstPrompt ? (
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
                    {(Object.keys(CRITERION_LABEL) as Array<keyof typeof CRITERION_LABEL>).map((key) => (
                      <Figure key={key} label={CRITERION_LABEL[key]} value={`${column.firstPrompt?.heuristic[key]} / 5`} />
                    ))}
                  </dl>
                ) : (
                  <p className="text-sm text-muted-foreground">No first prompt to score.</p>
                )}
              </Cell>
            ))}
          </Row>
        </div>
      </div>
    </div>
  );
}
