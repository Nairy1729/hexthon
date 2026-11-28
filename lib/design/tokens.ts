/**
 * The Ledger palette as plain values, for the two consumers that cannot read
 * CSS variables: Monaco themes and the design spec test. `app/globals.css`
 * holds the same values for everything else; a test keeps the two in step.
 */
export const LEDGER = {
  light: {
    background: "#f8fafc",
    surface: "#ffffff",
    border: "#e2e8f0",
    ink: "#0f172a",
    inkMuted: "#64748b",
    accent: "#2563eb",
    pass: "#059669",
    /** Pass as text on a pass tint: 4.5:1 there. `pass` is 4.1:1 on the tint over the page. */
    passInk: "#065f46",
    warn: "#d97706",
    /** Warning as text: 4.5:1 on the page and on a warn tint. `warn` is 3.4:1, for fills and icons. */
    warnInk: "#92400e",
    fail: "#dc2626",
  },
  dark: {
    background: "#090d16",
    surface: "#0f172a",
    border: "#1e293b",
    ink: "#f8fafc",
    inkMuted: "#94a3b8",
    accent: "#60a5fa",
    pass: "#10b981",
    passInk: "#34d399",
    warn: "#f59e0b",
    warnInk: "#fbbf24",
    fail: "#f43f5e",
  },
} as const;

export type LedgerMode = keyof typeof LEDGER;

export const MONACO_THEME = { light: "verdict-light", dark: "verdict-dark" } as const;

/** "#rrggbb" plus an alpha byte, for Monaco's highlight colors. */
export function withAlpha(hex: string, alpha: number): string {
  const byte = Math.round(Math.max(0, Math.min(1, alpha)) * 255)
    .toString(16)
    .padStart(2, "0");
  return `${hex}${byte}`;
}
