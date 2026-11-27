"use client";

import { useRouter } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
  type TooltipContentProps,
} from "recharts";
import { computeChallengeAverages, computeScatter, type ScatterPoint } from "@/lib/evaluator/stats";
import type { DashboardRow } from "@/lib/evaluator/types";

const TICK = { fontSize: 11, fontFamily: "var(--font-geist-mono)", fill: "var(--muted-foreground)" };
// Challenges are told apart by shape first (circle, square, triangle), then by fill: accent, pass, warn.
const SERIES_COLORS = ["var(--chart-1)", "var(--chart-3)", "var(--chart-4)"];
const SERIES_SHAPES = ["circle", "square", "triangle"] as const;

function Panel({ title, caption, children }: { title: string; caption: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2 border border-border p-3">
      <div>
        <h2 className="text-sm font-medium">{title}</h2>
        <p className="text-xs text-muted-foreground">{caption}</p>
      </div>
      {children}
    </section>
  );
}

function ChartEmpty({ message }: { message: string }) {
  return (
    <div className="flex h-64 items-center justify-center border border-dashed border-border px-4 text-center text-sm text-muted-foreground">
      {message}
    </div>
  );
}

function ScatterTooltip({ active, payload }: TooltipContentProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload as ScatterPoint | undefined;
  if (!point) return null;
  return (
    <div className="flex flex-col gap-0.5 rounded-md border border-border bg-popover px-2 py-1.5 font-mono text-xs text-popover-foreground">
      <span className="font-sans text-sm font-medium">{point.candidate}</span>
      <span className="font-sans text-muted-foreground">{point.challenge}</span>
      <span>score {point.total} / 100</span>
      <span>
        tokens {point.tokensUsed.toLocaleString("en-US")} ({point.x}% of budget)
      </span>
      <span>correctness {point.y} / 50</span>
      <span>net savings {point.savingsPct === null ? "—" : `${point.savingsPct}%`}</span>
      <span>
        {point.z} {point.z === 1 ? "prompt" : "prompts"}
      </span>
    </div>
  );
}

function CorrectnessChart({ rows }: { rows: DashboardRow[] }) {
  const router = useRouter();
  const { points, medianX, medianY } = computeScatter(rows);
  const challenges = [...new Set(points.map((point) => point.challenge))].sort();
  const maxX = Math.max(100, ...points.map((point) => Math.ceil(point.x / 10) * 10));

  return (
    <Panel
      title="Correctness vs token efficiency"
      caption="Each dot is a scored session. Left is cheaper, up is more correct. Dashed lines are the medians; click a dot to open its scorecard."
    >
      {points.length === 0 ? (
        <ChartEmpty message="0 scored sessions match these filters, so there is nothing to plot." />
      ) : (
        <div className="relative h-64" role="img" aria-label={`Scatter of ${points.length} sessions: tokens used against correctness`}>
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 8, right: 12, bottom: 20, left: 0 }}>
              <CartesianGrid stroke="var(--border)" />
              <XAxis
                type="number"
                dataKey="x"
                name="Tokens used"
                unit="%"
                domain={[0, maxX]}
                tick={TICK}
                tickLine={false}
                label={{ value: "Tokens used, % of budget", position: "insideBottom", offset: -12, style: { ...TICK, fontFamily: "var(--font-geist-sans)" } }}
              />
              <YAxis
                type="number"
                dataKey="y"
                name="Correctness"
                domain={[0, 50]}
                ticks={[0, 10, 20, 30, 40, 50]}
                tick={TICK}
                tickLine={false}
                width={32}
              />
              <ZAxis type="number" dataKey="z" range={[48, 200]} name="Prompts" />
              <Tooltip content={ScatterTooltip} cursor={{ strokeDasharray: "3 3", stroke: "var(--border)" }} isAnimationActive={false} />
              {medianX !== null ? <ReferenceLine x={medianX} stroke="var(--muted-foreground)" strokeDasharray="4 4" /> : null}
              {medianY !== null ? <ReferenceLine y={medianY} stroke="var(--muted-foreground)" strokeDasharray="4 4" /> : null}
              {challenges.length > 1 ? (
                <Legend iconType="square" iconSize={8} verticalAlign="top" align="right" wrapperStyle={{ fontSize: 11 }} />
              ) : null}
              {challenges.map((challenge, index) => (
                <Scatter
                  key={challenge}
                  name={challenge}
                  data={points.filter((point) => point.challenge === challenge)}
                  fill={SERIES_COLORS[index % SERIES_COLORS.length]}
                  shape={SERIES_SHAPES[index % SERIES_SHAPES.length]}
                  isAnimationActive={false}
                  cursor="pointer"
                  onClick={(data: unknown) => {
                    const point = (data as { payload?: ScatterPoint; sessionId?: string } | undefined);
                    const id = point?.payload?.sessionId ?? point?.sessionId;
                    if (id) router.push(`/evaluator/sessions/${id}`);
                  }}
                />
              ))}
            </ScatterChart>
          </ResponsiveContainer>
          <span className="pointer-events-none absolute top-2 left-10 font-mono text-xs text-muted-foreground">efficient and correct</span>
          <span className="pointer-events-none absolute top-2 right-4 hidden font-mono text-xs text-muted-foreground sm:inline">correct, token-heavy</span>
          <span className="pointer-events-none absolute bottom-10 left-10 font-mono text-xs text-muted-foreground">efficient, incomplete</span>
          <span className="pointer-events-none absolute right-4 bottom-10 font-mono text-xs text-muted-foreground">costly and incomplete</span>
        </div>
      )}
    </Panel>
  );
}

function AverageChart({ rows }: { rows: DashboardRow[] }) {
  const data = computeChallengeAverages(rows);
  return (
    <Panel title="Average component scores by challenge" caption="Mean points per component across scored sessions, stacked to the average total.">
      {data.length === 0 ? (
        <ChartEmpty message="0 scored sessions match these filters, so there are no averages." />
      ) : (
        <div className="h-64" role="img" aria-label={`Stacked bars of average component scores for ${data.length} challenges`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="challenge" tick={TICK} tickLine={false} axisLine={false} />
              <YAxis domain={[0, 100]} tick={TICK} tickLine={false} axisLine={false} width={32} />
              <Tooltip
                isAnimationActive={false}
                cursor={{ fill: "var(--muted)" }}
                contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 6, fontSize: 12, fontFamily: "var(--font-geist-mono)" }}
              />
              <Legend iconType="square" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="promptQuality" name="Prompt Quality" stackId="a" fill="var(--chart-1)" isAnimationActive={false} />
              <Bar dataKey="promptImprovement" name="Prompt Improvement" stackId="a" fill="var(--chart-2)" isAnimationActive={false} />
              <Bar dataKey="testCases" name="Test Cases" stackId="a" fill="var(--chart-3)" isAnimationActive={false} />
              <Bar dataKey="debugTestCases" name="Debug Test Cases" stackId="a" fill="var(--chart-4)" isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  );
}

export function DashboardCharts({ rows }: { rows: DashboardRow[] }) {
  return (
    <div className="grid gap-4 min-[1100px]:grid-cols-2">
      <CorrectnessChart rows={rows} />
      <AverageChart rows={rows} />
    </div>
  );
}
