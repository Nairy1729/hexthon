import type { BuildContextInput } from "../context/build";
import { ALL_TECHNIQUES_ON } from "../flags";
import type { ChallengeInput, TurnInput } from "../types";

const fence = "```";

export const challenge: ChallengeInput = {
  title: "LRU cache",
  statementMd: [
    "# LRU cache",
    "",
    "Implement an LRU cache that evicts the least recently used key when capacity is exceeded.",
    "",
    "## Function signature",
    "",
    `${fence}python`,
    "def run_lru(capacity: int, operations: list[list]) -> list:",
    fence,
    "",
    `${fence}javascript`,
    "function runLru(capacity, operations)",
    fence,
    "",
    "## Edge cases",
    "",
    "- capacity of 1",
    "- get on a missing key returns -1",
  ].join("\n"),
  functionSignature: { python: "run_lru", javascript: "runLru" },
};

/** About `lines` lines of Python, one distinct statement per line. */
export function makeCode(lines: number, tweak?: { line: number; text: string }[]): string {
  const out = ["def run_lru(capacity, operations):", "    cache = {}", "    order = []", "    results = []"];
  for (let index = 0; out.length < lines - 1; index += 1) {
    out.push(`    value_${index} = len(order) + ${index}  # step ${index} of the operation loop`);
  }
  out.push("    return results");
  for (const change of tweak ?? []) out[change.line] = change.text;
  return out.join("\n");
}

export const CODE_60 = makeCode(60);

export function makeTurn(index: number, code = CODE_60): TurnInput {
  return {
    turnIndex: index,
    prompt: `Turn ${index}: implement run_lru handling the capacity of one case and the eviction order. Return -1 for a missing key.`,
    responseText: [
      `I rewrote the function for turn ${index}. It tracks recency with an ordered list and evicts the oldest key when the capacity is exceeded, then returns the collected results for every get operation in order. This explanation is deliberately long so that trimming it to 240 characters changes the text: it keeps going with extra detail about complexity and tradeoffs.`,
      "",
      `${fence}python`,
      code,
      fence,
    ].join("\n"),
    passedCount: Math.min(8, 3 + index),
    totalCount: 8,
    failingPublic: index < 4 ? ["evicts the oldest key"] : [],
  };
}

export function makeTurns(count: number): TurnInput[] {
  return Array.from({ length: count }, (_, index) => makeTurn(index));
}

export function makeInput(overrides: Partial<BuildContextInput> = {}): BuildContextInput {
  return {
    session: {
      phase: "generating",
      language: "python",
      lastCodeSent: null,
      contextSummary: null,
    },
    challenge,
    turns: makeTurns(5),
    currentCode: CODE_60,
    lastRun: { passedCount: 6, totalCount: 8, publicFailing: ["evicts the oldest key"], hiddenFailing: 1 },
    prompt: "Fix the eviction order when the capacity is reached.",
    flags: { ...ALL_TECHNIQUES_ON },
    provider: "anthropic",
    ...overrides,
  };
}
