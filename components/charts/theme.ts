/** Shared chart constants. Colours are never literal here; `useChartColors` resolves the CSS tokens. */

export const CHART_HEIGHTS = { dense: 160, default: 240, hero: 320 } as const;
export type ChartHeight = keyof typeof CHART_HEIGHTS | number;

export function chartHeightPx(height: ChartHeight | undefined): number {
  if (typeof height === "number") return height;
  return CHART_HEIGHTS[height ?? "default"];
}

/** Below a 1100px container the body follows this aspect ratio, clamped to 200px and the hero height. */
export const DEFAULT_ASPECT = 16 / 9;
export const MIN_BODY_HEIGHT = 200;

export const CHART_FONT_SIZE = 13;
export const CHART_FONT_FAMILY = "var(--font-geist-mono), ui-monospace, monospace";

/** Series animate once, on first mount, for this long. */
export const MOUNT_ANIMATION_MS = 600;

export const SERIES_COLOR_KEYS = ["chart1", "chart2", "chart3", "chart4", "chart5"] as const;
export type SeriesColorKey = (typeof SERIES_COLOR_KEYS)[number];
