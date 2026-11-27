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
      expect(value(text, "warn")).toBe(p.warn);
      expect(value(text, "warn-ink")).toBe(p.warnInk);
      expect(value(text, "fail")).toBe(p.fail);
    }
  });

  it("keeps controls at 6px and cards at 8px", () => {
    expect(css).toMatch(/--radius-md:\s*6px/);
    expect(css).toMatch(/--radius-card:\s*8px/);
  });
});
