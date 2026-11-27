/** Pure scale helpers shared by every chart: nice ticks, linear mapping, label thinning and marker paths. */

const MULTIPLIERS = [0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10, 20];

/** 4 to 6 round ticks covering [min, max], closest to `target` and tightest around the data. */
export function niceTicks(min: number, max: number, target = 5): number[] {
  const lo = Math.min(min, max);
  let hi = Math.max(min, max);
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return [0, 1, 2, 3, 4];
  if (hi === lo) hi = lo === 0 ? 1 : lo + Math.abs(lo);
  const span = hi - lo;
  const base = 10 ** Math.floor(Math.log10(span / Math.max(1, target - 1)));
  let best: { start: number; step: number; count: number } | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const multiplier of MULTIPLIERS) {
    const step = multiplier * base;
    const start = Math.floor(lo / step + 1e-9) * step;
    const end = Math.ceil(hi / step - 1e-9) * step;
    const count = Math.round((end - start) / step) + 1;
    if (count < 4 || count > 6) continue;
    const score = Math.abs(count - target) + (end - start - span) / span;
    if (score < bestScore) {
      bestScore = score;
      best = { start, step, count };
    }
  }
  if (!best) {
    const step = span / 4;
    best = { start: lo, step, count: 5 };
  }
  const { start, step, count } = best;
  return Array.from({ length: count }, (_, index) => Number((start + index * step).toFixed(10)));
}

/** Maps `value` from `domain` onto `range`, linearly. A zero-width domain maps to the range start. */
export function linear(domain: readonly [number, number], range: readonly [number, number]) {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const span = d1 - d0;
  return (value: number) => (span === 0 ? r0 : r0 + ((value - d0) / span) * (r1 - r0));
}

/** Truncates with an ellipsis so a label fits `maxChars`; labels are never rotated. */
export function truncateLabel(label: string, maxChars: number): string {
  if (maxChars <= 1) return label.slice(0, 1);
  return label.length <= maxChars ? label : `${label.slice(0, maxChars - 1)}…`;
}

/** Approximate width of a 13px Geist Mono label. */
export function labelWidth(text: string): number {
  return text.length * 7.8;
}

/** Keeps every n-th tick so labels of `maxLabelPx` never collide over `spanPx`; the first and last always stay. */
export function thinTicks<T>(ticks: readonly T[], spanPx: number, maxLabelPx: number): T[] {
  if (ticks.length <= 2) return [...ticks];
  const gap = spanPx / (ticks.length - 1);
  const every = Math.max(1, Math.ceil((maxLabelPx + 12) / Math.max(1, gap)));
  if (every === 1) return [...ticks];
  const kept = ticks.filter((_, index) => index % every === 0);
  const lastIndex = ticks.length - 1;
  if (lastIndex % every !== 0) {
    if (kept.length > 1) kept.pop();
    kept.push(ticks[lastIndex] as T);
  }
  return kept;
}

export type MarkerShape = "circle" | "square" | "triangle" | "diamond";
export const MARKER_SHAPES: readonly MarkerShape[] = ["circle", "square", "triangle", "diamond"];

/** An SVG path for a marker centred on (cx, cy) whose area roughly matches a circle of radius r. */
export function markerPath(shape: MarkerShape, cx: number, cy: number, r: number): string {
  const f = (n: number) => Number(n.toFixed(2));
  switch (shape) {
    case "square": {
      const h = r * 0.89;
      return `M${f(cx - h)},${f(cy - h)}H${f(cx + h)}V${f(cy + h)}H${f(cx - h)}Z`;
    }
    case "triangle": {
      const h = r * 1.35;
      return `M${f(cx)},${f(cy - h)}L${f(cx + h * 0.87)},${f(cy + h * 0.5)}L${f(cx - h * 0.87)},${f(cy + h * 0.5)}Z`;
    }
    case "diamond": {
      const h = r * 1.25;
      return `M${f(cx)},${f(cy - h)}L${f(cx + h)},${f(cy)}L${f(cx)},${f(cy + h)}L${f(cx - h)},${f(cy)}Z`;
    }
    default:
      return `M${f(cx - r)},${f(cy)}A${f(r)},${f(r)} 0 1 0 ${f(cx + r)},${f(cy)}A${f(r)},${f(r)} 0 1 0 ${f(cx - r)},${f(cy)}Z`;
  }
}
