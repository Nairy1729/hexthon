import { describe, expect, it } from "vitest";
import { summaryLine } from "./summary-text";

describe("summaryLine", () => {
  it("takes the first prose paragraph and strips markdown", () => {
    const md = "# LRU cache\n\nImplement a **least recently used** cache with `get` and `put`.\n\n## Examples\n";
    expect(summaryLine(md)).toBe("Implement a least recently used cache with get and put.");
  });

  it("cuts long text at a word boundary", () => {
    const line = summaryLine(`${"word ".repeat(60)}`, 40);
    expect(line.endsWith("...")).toBe(true);
    expect(line.length).toBeLessThanOrEqual(43);
  });

  it("returns an empty string when there is no prose", () => {
    expect(summaryLine("# Only a heading")).toBe("");
  });
});