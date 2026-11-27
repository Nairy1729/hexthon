"use client";

import { useRouter } from "next/navigation";
import { ChartFrame } from "@/components/charts/ChartFrame";
import { LazyBars, LazyScatterPlot } from "@/components/charts/lazy";
import type { ScatterDatum, ScatterQuadrants } from "@/components/charts/ScatterPlot";
import type { BarSeries } from "@/components/charts/Bars";
import type { ChartColumn } from "@/components/charts/summary";
import { formatInt, formatNumber, formatPct } from "@/lib/format/number";
import { computeChallengeAverages, computeScatter, type ChallengeAverages, type ScatterPoint } from "@/lib/evaluator/stats";
import type { DashboardRow } from "@/lib/evaluator/types";

const QUADRANTS: ScatterQuadrants = {
  topLeft: "efficient and correct",
  topRight: "correct, token-heavy",
  bottomLeft: "efficient, incomplete",
  bottomRight: "costly and incomplete",
};

const SCATTER_COLUMNS: ChartColumn<ScatterPoint>[] = [
  { key: "candidate", header: "Candidate" },
  { key: "challenge", header: "Challenge" },
  { key: "x", header: "Tokens, % of budget", format: (_, row) => formatPct(row.x) },
  { key: "y", header: "Correctness, of 50", format: (_, row) => formatInt(row.y) },
  { key: "z", header: "Prompts", format: (_, row) => formatInt(row.z) },
  { key: "total", header: "Total", format: (_, row) => formatInt(row.total) },
];

function toDatum(point: ScatterPoint): ScatterDatum {
  const rows = [
    { label: "score", value: `${formatInt(point.total)} / 100` },
    { label: "tokens", value: `${formatInt(point.tokensUsed)} (${formatPct(point.x)})` },
    { label: "correctness", value: `${formatInt(point.y)} / 50` },
    { label: "net savings", value: point.savingsPct === null ? "—" : formatPct(point.savingsPct) },
    { label: point.z === 1 ? "prompt" : "prompts", value: formatInt(point.z) },
  ];
  return {
    id: point.sessionId,
    x: point.x,
    y: point.y,
    size: point.z,
    group: point.challenge,
    tooltip: { title: point.candidate, subtitle: point.challenge, rows },
    announcement: `${point.candidate}, ${point.challenge}: ${rows.map((row) => `${row.label} ${row.value}`).join(", ")}.`,
  };
}

function CorrectnessChart({ rows }: { rows: DashboardRow[] }) {
  const router = useRouter();
  const { points, medianX, medianY } = computeScatter(rows);
  const data = points.map(toDatum);
  const summary =
    points.length === 0
      ? undefined
      : `Scatter of ${formatInt(points.length)} scored sessions: tokens used against correctness. ` +
        `Median tokens ${medianX === null ? "—" : formatPct(medianX)} of budget, median correctness ${medianY === null ? "—" : formatNumber(medianY)} of 50.`;

  return (
    <ChartFrame
      title="Correctness vs token efficiency"
      description="Each marker is a scored session, sized by prompt count. Left is cheaper, up is more correct; dashed lines are the medians. Click or press Enter on a marker to open its scorecard."
      headingLevel={2}
      skeleton="scatter"
      data={points}
      columns={SCATTER_COLUMNS}
      summary={summary}
      emptyMessage="0 scored sessions match these filters, so there is nothing to plot."
      footer={
        points.length > 0 ? (
          <p className="text-xs text-muted-foreground @min-[900px]:hidden">
            Top left is efficient and correct, top right correct but token-heavy, bottom left efficient but incomplete, bottom right costly and incomplete.
          </p>
        ) : null
      }
    >
      {({ width, height }) => (
        <LazyScatterPlot
          width={width}
          height={height}
          points={data}
          xMin={100}
          yDomain={[0, 50]}
          xLabel="tokens, % of budget"
          yLabel="correctness / 50"
          formatX={(value) => `${formatInt(value)}%`}
          formatY={formatInt}
          medianX={medianX}
          medianY={medianY}
          quadrants={QUADRANTS}
          onSelect={(id) => router.push(`/evaluator/sessions/${id}`)}
          ariaLabel={`Scatter of ${points.length} sessions: tokens used against correctness`}
        />
      )}
    </ChartFrame>
  );
}

const COMPONENT_SERIES: BarSeries[] = [
  { key: "promptQuality", label: "Prompt Quality", color: "chart1", stack: "score" },
  { key: "promptImprovement", label: "Prompt Improvement", color: "chart2", stack: "score" },
  { key: "testCases", label: "Test Cases", color: "chart3", stack: "score" },
  { key: "debugTestCases", label: "Debug Test Cases", color: "chart4", stack: "score" },
];

const total = (row: ChallengeAverages) => row.promptQuality + row.promptImprovement + row.testCases + row.debugTestCases;
const points = (value: number) => formatNumber(value);

const AVERAGE_COLUMNS: ChartColumn<ChallengeAverages>[] = [
  { key: "challenge", header: "Challenge" },
  { key: "sessions", header: "Sessions", format: (_, row) => formatInt(row.sessions) },
  { key: "promptQuality", header: "Prompt Quality", format: (_, row) => points(row.promptQuality) },
  { key: "promptImprovement", header: "Prompt Improvement", format: (_, row) => points(row.promptImprovement) },
  { key: "testCases", header: "Test Cases", format: (_, row) => points(row.testCases) },
  { key: "debugTestCases", header: "Debug Test Cases", format: (_, row) => points(row.debugTestCases) },
];

function AverageChart({ rows }: { rows: DashboardRow[] }) {
  const data = computeChallengeAverages(rows);
  const best = data.reduce<ChallengeAverages | null>((top, row) => (top === null || total(row) > total(top) ? row : top), null);
  const summary = best
    ? `Stacked average component scores for ${formatInt(data.length)} ${data.length === 1 ? "challenge" : "challenges"}; the highest average total is ${points(total(best))} of 100 on ${best.challenge}.`
    : undefined;
  return (
    <ChartFrame
      title="Average component scores by challenge"
      description="Mean points per component across scored sessions, stacked to the average total out of 100."
      headingLevel={2}
      data={data}
      columns={AVERAGE_COLUMNS}
      summary={summary}
      emptyMessage="0 scored sessions match these filters, so there are no averages."
    >
      {({ width, height }) => (
        <LazyBars
          width={width}
          height={height}
          data={data}
          categoryKey="challenge"
          series={COMPONENT_SERIES}
          yMax={100}
          formatValue={points}
          totals
          tooltipExtra={(row) => [{ label: "sessions", value: formatInt(typeof row.sessions === "number" ? row.sessions : 0) }]}
        />
      )}
    </ChartFrame>
  );
}

/** Scatter and stacked bars side by side from a 1100px container, stacked below it. */
export function DashboardCharts({ rows }: { rows: DashboardRow[] }) {
  return (
    <div className="@container min-w-0">
      <div className="grid min-w-0 gap-4 @min-[1100px]:grid-cols-2 [&>*]:min-w-0">
        <CorrectnessChart rows={rows} />
        <AverageChart rows={rows} />
      </div>
    </div>
  );
}
