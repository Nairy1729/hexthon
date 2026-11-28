import { describe, expect, it } from "vitest";
import { logStatusAggregation } from "@/lib/db/seed/log-status-aggregation";
import { lruCache } from "@/lib/db/seed/lru-cache";
import type { SeedChallenge } from "@/lib/db/seed/types";
import { SYNTHETIC_PERSONAS, preciseDebugPrompt } from "@/lib/synthetic/personas";
import {
  CLARIFY_CODE_WITHHELD,
  classifyPrompt,
  createFenceRedactor,
  redactClarifyFences,
  renderClarifyReply,
  type GateChallenge,
} from "./gate";

function gateFor(seed: SeedChallenge, extra: Partial<GateChallenge> = {}): GateChallenge {
  return {
    title: seed.title,
    statement: seed.statementMd,
    functionNames: [seed.functionSignature.python, seed.functionSignature.javascript],
    publicTestNames: seed.testCases.filter((test) => test.visibility === "public").map((test) => test.name),
    language: "python",
    ...extra,
  };
}

const lru = gateFor(lruCache);
const logs = gateFor(logStatusAggregation);
const priyaPrompt = SYNTHETIC_PERSONAS.find((persona) => persona.key === "priya")?.firstPrompt ?? "";

describe("classifyPrompt", () => {
  it("answers a bare request with clarifying questions and no code", () => {
    const result = classifyPrompt("do something solve this problem", lru, "generating");
    expect(result.mode).toBe("clarify");
    expect(result.reasons).toContain("bare solution request");
    const reply = renderClarifyReply(lru);
    expect(reply).not.toContain("```");
    const lines = reply.split("\n");
    expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(lines.length).toBeLessThanOrEqual(5);
    expect(lines.every((line) => line.endsWith("?"))).toBe(true);
  });

  it("does not name a hidden test in the clarify reply", () => {
    const hidden = lruCache.testCases.filter((test) => test.visibility === "hidden").map((test) => test.name);
    const reply = renderClarifyReply(lru);
    for (const name of hidden) expect(reply).not.toContain(name);
  });

  it("clarifies a pasted log-status statement", () => {
    const pasted = logStatusAggregation.statementMd.split("## Function signature")[0] ?? "";
    expect(classifyPrompt(pasted, logs, "generating").mode).toBe("clarify");
  });

  it("clarifies fix it while debugging", () => {
    const debug = gateFor(lruCache, {
      failingTestNames: ["get_refreshes_recency", "long_sequence_interleaved"],
      currentCode: lruCache.referenceSolutions[0]?.code ?? "",
    });
    const result = classifyPrompt("fix it", debug, "debugging");
    expect(result.mode).toBe("clarify");
    expect(result.reasons).toContain("bare solution request");
  });

  it("gives at least a partial answer to a stated function with an empty-input rule", () => {
    const prompt =
      "Write a function aggregate_logs that computes the count and avgLatencyMs per status given lines, return {} for empty input";
    expect(["partial", "full"]).toContain(classifyPrompt(prompt, logs, "generating").mode);
  });

  it("answers the calibrated LRU prompt in full", () => {
    expect(priyaPrompt).not.toBe("");
    expect(classifyPrompt(priyaPrompt, lru, "generating").mode).toBe("full");
  });

  it("answers the calibrated debug prompt in full", () => {
    const debug = gateFor(lruCache, {
      failingTestNames: ["get_refreshes_recency", "long_sequence_interleaved"],
      currentCode: lruCache.referenceSolutions[0]?.code ?? "",
    });
    const prompt = preciseDebugPrompt("run_lru", {
      failingPublic: [],
      keywords: ["get", "recency", "move_to_end", "delete"],
    });
    expect(classifyPrompt(prompt, debug, "debugging").mode).toBe("full");
  });
});

describe("clarify fence guard", () => {
  const reply = "Here you go:\n```python\ndef run_lru():\n    pass\n```\nWhat is the capacity?";

  it("replaces every fence with the withheld note", () => {
    const result = redactClarifyFences(reply);
    expect(result.redacted).toBe(true);
    expect(result.text).not.toContain("```");
    expect(result.text).toContain(CLARIFY_CODE_WITHHELD);
    expect(result.text).toContain("What is the capacity?");
  });

  it("streams to the same text as the batch guard, even with fences split across chunks", () => {
    const redactor = createFenceRedactor();
    let out = "";
    for (const chunk of ["Here you go:\n`", "``py", "thon\ndef run_lru():\n    pass\n``", "`\nWhat is the capacity?"]) {
      out += redactor.push(chunk);
    }
    out += redactor.end();
    expect(out).toBe(redactClarifyFences(reply).text);
  });

  it("leaves text without fences unchanged", () => {
    expect(redactClarifyFences("What is the capacity?")).toEqual({ text: "What is the capacity?", redacted: false });
  });
});
