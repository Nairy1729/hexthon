import type { TooltipContentProps } from "recharts";
import type { MarkerShape } from "./scale";
import { Swatch } from "./Swatch";

export type TooltipRow = {
  label: string;
  value: string;
  color?: string;
  shape?: MarkerShape;
  variant?: "solid" | "hatched" | "outline";
};

export type TooltipModel = { title: string; subtitle?: string; rows: TooltipRow[] };

/** The one tooltip every chart uses: card surface, 1px border, floating shadow, right-aligned mono values. */
export function ChartTooltip({ model, maxWidth }: { model: TooltipModel; maxWidth?: number }) {
  return (
    <div
      role="presentation"
      className="pointer-events-none flex min-w-40 flex-col gap-1 rounded-md border border-border bg-card px-2 py-1.5 font-mono text-[13px] text-card-foreground"
      style={{ boxShadow: "var(--shadow-float)", maxWidth: maxWidth ?? 288 }}
    >
      <div className="flex flex-col">
        <span className="truncate font-medium">{model.title}</span>
        {model.subtitle ? <span className="truncate text-muted-foreground">{model.subtitle}</span> : null}
      </div>
      <dl className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-0.5">
        {model.rows.map((row) => (
          <div key={row.label} className="contents">
            <dt className="flex min-w-0 items-center gap-2 text-muted-foreground">
              <span className="flex w-2.5 shrink-0 justify-center">
                {row.color ? <Swatch color={row.color} shape={row.shape} variant={row.variant} /> : null}
              </span>
              <span className="truncate">{row.label}</span>
            </dt>
            <dd className="text-right tabular-nums">{row.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/**
 * Top-left corner for a tooltip of `tip` size next to `anchor`, kept inside a `box` with 4px of
 * padding: to the right and above by default, flipped when it would cross an edge.
 */
export function placeTooltip(
  anchor: { x: number; y: number },
  tip: { width: number; height: number },
  box: { width: number; height: number },
  gap = 12,
): { left: number; top: number } {
  const pad = 4;
  let left = anchor.x + gap;
  if (left + tip.width > box.width - pad) left = anchor.x - gap - tip.width;
  let top = anchor.y - gap - tip.height;
  if (top < pad) top = anchor.y + gap;
  const clamp = (value: number, max: number) => Math.max(pad, Math.min(value, Math.max(pad, max)));
  return { left: clamp(left, box.width - tip.width - pad), top: clamp(top, box.height - tip.height - pad) };
}

/** Adapts ChartTooltip to a recharts `<Tooltip content>`: `build` turns the hovered row into a model. */
export function rechartsTooltip<Row>(build: (row: Row) => TooltipModel | null, maxWidth?: number) {
  return function RechartsChartTooltip({ active, payload }: TooltipContentProps) {
    if (!active || !payload || payload.length === 0) return null;
    const row = payload[0]?.payload as Row | undefined;
    if (!row) return null;
    const model = build(row);
    return model ? <ChartTooltip model={model} maxWidth={maxWidth} /> : null;
  };
}
