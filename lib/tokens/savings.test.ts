import { describe, expect, it } from "vitest";
import { computeLedgerTokens } from "./savings";

describe("computeLedgerTokens", () => {
  it("bills prompt plus completion and saves nothing when prompt equals raw", () => {
    expect(
      computeLedgerTokens({ rawTokensEstimated: 900, promptTokens: 900, completionTokens: 250 }),
    ).toEqual({
      rawTokensEstimated: 900,
      promptTokens: 900,
      completionTokens: 250,
      actualTokens: 1150,
      savedTokens: 0,
    });
  });

  it("computes savings on the prompt side only", () => {
    const ledger = computeLedgerTokens({
      rawTokensEstimated: 2000,
      promptTokens: 1200,
      completionTokens: 400,
    });
    expect(ledger.savedTokens).toBe(800);
    expect(ledger.actualTokens).toBe(1600);
  });

  it("never reports negative savings", () => {
    expect(
      computeLedgerTokens({ rawTokensEstimated: 500, promptTokens: 520, completionTokens: 10 })
        .savedTokens,
    ).toBe(0);
  });

  it("ignores a large completion when computing savings", () => {
    expect(
      computeLedgerTokens({ rawTokensEstimated: 1000, promptTokens: 1000, completionTokens: 5000 })
        .savedTokens,
    ).toBe(0);
  });
});
