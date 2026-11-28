import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LEDGER } from "./tokens";

function block(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`);
  return css.slice(start, css.indexOf("}", start));
}

function value(blockText: string, name: string): string {
  return new RegExp(`--${name}:\\s*(#[0-9a-f]{6});`).exec(blockText)?.[1] ?? "missing";
}

function rgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as [number, number, number];
}

/** `top` at `alpha` over an opaque `ground`, as the browser composites `bg-x/10`. */
function mix(top: string, ground: string, alpha: number): [number, number, number] {
  const a = rgb(top);
  const b = rgb(ground);
  return [0, 1, 2].map((i) => a[i]! * alpha + b[i]! * (1 - alpha)) as [number, number, number];
}

function luminance([r, g, b]: [number, number, number]): number {
  const channel = (value: number) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrast(text: string, ground: [number, number, number]): number {
  const [hi, lo] = [luminance(rgb(text)), luminance(ground)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe("Ledger tokens", () => {
  const css = readFileSync("app/globals.css", "utf8");
  const light = block(css, ":root");
  const dark = block(css, ".dark");

  it("matches the palette in app/globals.css for both modes", () => {
    for (const [mode, text] of [["light", light], ["dark", dark]] as const) {
      const p = LEDGER[mode];
      expect(value(text, "background")).toBe(p.background);
      expect(value(text, "card")).toBe(p.surface);
      expect(value(text, "border")).toBe(p.border);
      expect(value(text, "foreground")).toBe(p.ink);
      expect(value(text, "muted-foreground")).toBe(p.inkMuted);
      expect(value(text, "primary")).toBe(p.accent);
      expect(value(text, "pass")).toBe(p.pass);
      expect(value(text, "pass-ink")).toBe(p.passInk);
      expect(value(text, "warn")).toBe(p.warn);
      expect(value(text, "warn-ink")).toBe(p.warnInk);
      expect(value(text, "fail")).toBe(p.fail);
    }
  });

  it("keeps pass and warn text at 4.5:1 on their 10% tint over the page and the card", () => {
    for (const mode of ["light", "dark"] as const) {
      const p = LEDGER[mode];
      for (const ground of [p.background, p.surface]) {
        expect(contrast(p.passInk, mix(p.pass, ground, 0.1))).toBeGreaterThanOrEqual(4.5);
        expect(contrast(p.warnInk, mix(p.warn, ground, 0.1))).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("keeps controls at 6px and cards at 8px", () => {
    expect(css).toMatch(/--radius-md:\s*6px/);
    expect(css).toMatch(/--radius-card:\s*8px/);
  });
});
