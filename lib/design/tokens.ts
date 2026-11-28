/**
 * The Ledger palette as plain values, for the two consumers that cannot read
 * CSS variables: Monaco themes and the design spec test. `app/globals.css`
 * holds the same values for everything else; a test keeps the two in step.
 */
export const LEDGER = {
  light: {
    background: "#f7f6f2",
    surface: "#ffffff",
    border: "#e4e2dc",
    ink: "#111110",
    inkMuted: "#5f5e5a",
    accent: "#1f4e79",
    pass: "#1b7f4e",
    /** Pass as text on a pass tint: 4.5:1 there. `pass` is 4.1:1 on the tint over the page. */
    passInk: "#146b41",
    warn: "#b7791f",
    /** Warning as text: 4.5:1 on the page and on a warn tint. `warn` is 3.4:1, for fills and icons. */
    warnInk: "#8a5a10",
    fail: "#b42318",
  },
  dark: {
    background: "#0f0f0e",
    surface: "#171716",
    border: "#2a2a28",
    ink: "#ecebe6",
    inkMuted: "#9c9b95",
    accent: "#7fb2e5",
    pass: "#5bc48a",
    passInk: "#5bc48a",
    warn: "#e2b04a",
    warnInk: "#e2b04a",
    fail: "#f0675e",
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
