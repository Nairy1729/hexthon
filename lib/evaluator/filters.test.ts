import { describe, expect, it } from "vitest";
import { activeFilterCount, dateRange, filtersToSearchParams, parseFilters } from "./filters";

const ID = "7d4d4e7e-0f43-4a1d-9a63-5c1f3d1d9e11";

describe("parseFilters", () => {
  it("reads every filter from a query string", () => {
    const filters = parseFilters(
      new URLSearchParams(`challenge=${ID}&language=python&phase=debugging&scored=scored&from=2026-11-01&to=2026-11-27&q=%20priya%20`),
    );
    expect(filters).toEqual({
      challenge: ID,
      language: "python",
      phase: "debugging",
      scored: "scored",
      from: "2026-11-01",
      to: "2026-11-27",
      q: "priya",
    });
    expect(activeFilterCount(filters)).toBe(7);
  });

  it("drops unknown and malformed values", () => {
    expect(
      parseFilters({ challenge: "not-a-uuid", language: "rust", phase: "done", scored: "maybe", from: "2026-13-45", to: "yesterday", q: "   " }),
    ).toEqual({});
  });

  it("takes the first value of a repeated Next.js search param", () => {
    expect(parseFilters({ language: ["javascript", "python"] })).toEqual({ language: "javascript" });
  });

  it("round-trips through the URL in a stable order", () => {
    const filters = parseFilters({ q: "okafor", phase: "expired", language: "python" });
    expect(filtersToSearchParams(filters).toString()).toBe("language=python&phase=expired&q=okafor");
    expect(parseFilters(filtersToSearchParams(filters))).toEqual(filters);
  });
});

describe("dateRange", () => {
  it("covers the whole last day", () => {
    const range = dateRange({ from: "2026-11-01", to: "2026-11-02" });
    expect(range.from?.toISOString()).toBe("2026-11-01T00:00:00.000Z");
    expect(range.to?.toISOString()).toBe("2026-11-02T23:59:59.999Z");
    expect(dateRange({})).toEqual({ from: null, to: null });
  });
});
