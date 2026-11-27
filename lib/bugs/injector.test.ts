import { describe, expect, it } from "vitest";
import { RESULT_MARKER } from "@/lib/execution/harness";
import type { RunnerTestCase } from "@/lib/execution/runner";
import type { Executor } from "@/lib/execution/types";
import { createHash } from "node:crypto";
import {
  InjectionImpossibleError,
  LAST_RESORT_KEY,
  orderCandidates,
  pickCleanCode,
  returnShadowTransform,
  selectAndApply,
  type InjectorTemplate,
} from "./injector";

const CODE = [
  "def add(a, b):",
  "    # marks: ALPHA BETA GAMMA DELTA",
  "    return a + b",
  "",
].join("\n");

const TESTS: RunnerTestCase[] = Array.from({ length: 8 }, (_, index) => ({
  id: `t${index + 1}`,
  name: `case ${index + 1}`,
  visibility: index < 3 ? "public" : "hidden",
  weight: 1,
  args: [index + 1, 1],
  expected: index + 2,
}));

/**
 * `FAILn` in the program fails the tests whose first argument is at most n.
 * A constant return fails everything. Anything else passes.
 */
const executor: Executor = {
  run: async (input) => {
    const { args } = JSON.parse(input.stdin) as { args: number[] };
    const first = args[0] ?? 0;
    const sum = first + (args[1] ?? 0);
    const marker = /FAIL(\d+)/.exec(input.program);
    let value: number | null = sum;
    if (input.program.includes("return None  # ")) value = null;
    else if (marker && first <= Number(marker[1])) value = sum + 1;
    return {
      stdout: `${RESULT_MARKER}${JSON.stringify(value)}\n`,
      stderr: "",
      exitCode: 0,
      durationMs: 1,
      timedOut: false,
    };
  },
};

function template(key: string, find: string, fails: number | null): InjectorTemplate {
  return {
    id: `id-${key}`,
    key,
    language: "python",
    localizationKeywords: [key, "area"],
    transform: {
      type: "regex_replace",
      pattern: find,
      flags: "",
      replacement: fails === null ? "NOOP" : `FAIL${fails}`,
      occurrence: 1,
    },
  };
}

function input(templates: InjectorTemplate[], seed = 1) {
  return {
    session: { id: "s1", seed, language: "python" as const, currentCode: CODE },
    challenge: { entryName: "add" },
    templates,
    testCases: TESTS,
    executor,
  };
}

const POOL = [
  template("alpha", "ALPHA", 3),
  template("beta", "BETA", 2),
  template("gamma", "GAMMA", 4),
  template("delta", "DELTA", 1),
  template("generic_comparison_flip", "BETA", 2),
];

describe("orderCandidates", () => {
  it("shuffles non-generic templates and always puts the generic one last", () => {
    for (let seed = 0; seed < 25; seed += 1) {
      const order = orderCandidates(POOL, "python", seed);
      expect(order.at(-1)?.key).toBe("generic_comparison_flip");
      expect(order).toHaveLength(5);
    }
  });

  it("ignores templates for the other language", () => {
    const other: InjectorTemplate = { ...template("js_only", "x", 1), language: "javascript" };
    expect(orderCandidates([...POOL, other], "python", 3).map((t) => t.key)).not.toContain("js_only");
  });

  it("does not depend on the input order", () => {
    const reversed = [...POOL].reverse();
    expect(orderCandidates(reversed, "python", 9).map((t) => t.key)).toEqual(
      orderCandidates(POOL, "python", 9).map((t) => t.key),
    );
  });
});

describe("selectAndApply", () => {
  it("returns the same template and diff for the same seed", async () => {
    const first = await selectAndApply(input(POOL, 77));
    const second = await selectAndApply(input([...POOL].reverse(), 77));
    expect(second.template.key).toBe(first.template.key);
    expect(second.diff).toBe(first.diff);
    expect(second.mutatedCode).toBe(first.mutatedCode);
    expect(first.diff).toContain("FAIL");
  });

  it("starts from a different candidate across a set of seeds", async () => {
    const firsts = new Set<string>();
    for (let seed = 0; seed < 30; seed += 1) {
      const result = await selectAndApply(input(POOL, seed));
      firsts.add(result.attempts[0]?.key ?? "");
    }
    expect(firsts.size).toBeGreaterThan(1);
    expect(firsts.has("generic_comparison_flip")).toBe(false);
  });

  it("records one attempt per scanned template with its failure count", async () => {
    const result = await selectAndApply(input(POOL, 5));
    expect(result.baselineRun.totalCount).toBe(8);
    const last = result.attempts.at(-1);
    expect(last?.key).toBe(result.template.key);
    expect(last?.failed).toBe(result.baselineRun.totalCount - result.baselineRun.passedCount);
    expect(result.lastResort).toBe(false);
  });

  it("skips a template that applies but breaks no test", async () => {
    const pool = [template("harmless", "ALPHA", 0), template("breaks", "BETA", 3)];
    let sawHarmlessFirst = false;
    for (let seed = 0; seed < 20; seed += 1) {
      const result = await selectAndApply(input(pool, seed));
      expect(result.template.key).toBe("breaks");
      const harmless = result.attempts.find((attempt) => attempt.key === "harmless");
      if (harmless) {
        sawHarmlessFirst = true;
        expect(harmless).toEqual({ key: "harmless", applied: true, failed: 0 });
      }
    }
    expect(sawHarmlessFirst).toBe(true);
  });

  it("skips a template that breaks every test when a better one exists", async () => {
    const result = await selectAndApply(
      input([template("everything", "ALPHA", 8), template("some", "BETA", 3)]),
    );
    expect(result.template.key).toBe("some");
    expect(result.lastResort).toBe(false);
  });

  it("prefers 2..total/2 failures over a single failure within three applicable templates", async () => {
    const pool = [
      template("one", "ALPHA", 1),
      template("six", "BETA", 6),
      template("three", "GAMMA", 3),
    ];
    for (let seed = 0; seed < 20; seed += 1) {
      const result = await selectAndApply(input(pool, seed));
      expect(result.template.key).toBe("three");
    }
  });

  it("accepts the first acceptable template when none is preferred", async () => {
    const pool = [template("one", "ALPHA", 1), template("six", "BETA", 6)];
    const result = await selectAndApply(input(pool, 4));
    const firstApplied = result.attempts[0]?.key;
    expect(result.template.key).toBe(firstApplied);
  });

  it("stops looking after three applicable templates once one is acceptable", async () => {
    const pool = [
      template("a", "ALPHA", 1),
      template("b", "BETA", 1),
      template("c", "GAMMA", 1),
      template("d", "DELTA", 3),
    ];
    const result = await selectAndApply(input(pool, 2));
    expect(result.attempts.length).toBeLessThanOrEqual(4);
    expect(result.attempts.filter((attempt) => attempt.applied).length).toBeLessThanOrEqual(3);
  });

  it("counts templates that do not apply as skipped, not scanned", async () => {
    const pool = [template("missing", "NOT_THERE", 3), template("works", "ALPHA", 3)];
    const result = await selectAndApply(input(pool, 1));
    expect(result.template.key).toBe("works");
    expect(result.attempts.find((attempt) => attempt.key === "missing")).toEqual({
      key: "missing",
      applied: false,
      failed: null,
    });
  });

  it("tries the generic template last", async () => {
    const pool = [
      template("zero", "ALPHA", 0),
      template("all", "GAMMA", 8),
      template("generic_comparison_flip", "BETA", 3),
    ];
    const result = await selectAndApply(input(pool, 3));
    expect(result.template.key).toBe("generic_comparison_flip");
    expect(result.attempts.at(-1)?.key).toBe("generic_comparison_flip");
  });

  it("uses the return-shadow last resort when no template applies", async () => {
    const result = await selectAndApply(input([template("missing", "NOT_THERE", 3)]));
    expect(result.lastResort).toBe(true);
    expect(result.template).toMatchObject({ id: null, key: LAST_RESORT_KEY });
    expect(result.mutatedCode).toContain("return None  # a + b");
    expect(result.baselineRun.passedCount).toBe(0);
    expect(result.attempts.at(-1)).toEqual({ key: LAST_RESORT_KEY, applied: true, failed: 8 });
  });

  it("uses the last resort when every applicable template is unacceptable", async () => {
    const result = await selectAndApply(
      input([template("none", "ALPHA", 0), template("all", "BETA", 8)]),
    );
    expect(result.lastResort).toBe(true);
  });

  it("throws when even the last resort cannot apply", async () => {
    await expect(
      selectAndApply({ ...input([]), session: { id: "s", seed: 1, language: "python", currentCode: "x = 1\n" } }),
    ).rejects.toBeInstanceOf(InjectionImpossibleError);
  });
});

describe("returnShadowTransform", () => {
  it("targets the first return inside the entry function, not one in a helper", async () => {
    const code = "def helper(x):\n    return x\n\ndef add(a, b):\n    return a + b\n";
    const result = await selectAndApply({
      session: { id: "s", seed: 1, language: "python", currentCode: code },
      challenge: { entryName: "add" },
      templates: [],
      testCases: TESTS,
      executor,
    });
    expect(result.mutatedCode).toContain("    return x\n");
    expect(result.mutatedCode).toContain("return None  # a + b");
  });

  it("uses a comment-preserving constant for javascript", () => {
    const transform = returnShadowTransform(
      "javascript",
      "function add(a, b) {\n  return a + b;\n}\n",
      "add",
    );
    expect(transform).toMatchObject({ replacement: "return null; // ", occurrence: 1 });
  });
});

describe("pickCleanCode", () => {
  const hash = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");
  const green = "def add(a, b):\n    return a + b\n";

  it("uses the editor code while it is what the last green run executed", () => {
    expect(pickCleanCode({ currentCode: green, lastGreen: { code: green, codeHash: hash(green) } })).toBe(green);
  });

  it("falls back to the green run's code after later edits", () => {
    const edited = `${green}\n# half-finished change\nx =\n`;
    expect(pickCleanCode({ currentCode: edited, lastGreen: { code: green, codeHash: hash(green) } })).toBe(green);
  });

  it("uses the editor code when there is no green run to compare with", () => {
    expect(pickCleanCode({ currentCode: green, lastGreen: null })).toBe(green);
  });
});