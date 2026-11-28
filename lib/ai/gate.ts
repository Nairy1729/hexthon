import { DEFAULT_WEIGHTS } from "@/lib/scoring/weights";
import { buildClarifyQuestions } from "./clarify-templates";
import {
  deriveChallengeTerms,
  SHARED_EDGE_TERMS,
} from "@/lib/scoring/heuristics";
import { buildSinglePromptInput, scoreSinglePrompt } from "@/lib/scoring/singlePrompt";
import { matchesWordStart, ngramCoverage, novelText } from "@/lib/scoring/text";

export type AssistantMode = "clarify" | "partial" | "full";

/** Everything the gate may read. Nouns are derived from the statement when omitted. */
export type GateChallenge = {
  /** Selects the hand-written clarify questions; unknown slugs get the generic set. */
  slug?: string;
  /** True in the debugging phase, so the questions ask about failing tests and the suspect. */
  debugging?: boolean;
  title: string;
  statement: string;
  functionNames: string[];
  parameterNames?: string[];
  outputKeys?: string[];
  nouns?: string[];
  /** Public test names, so a named test counts in the examples heuristic. */
  publicTestNames?: string[];
  /**
   * Failing test names known on the server. Entities, and heuristic inputs,
   * while debugging. Never copied into a reply.
   */
  failingTestNames?: string[];
  /** Editor code while debugging, so a quoted line counts. Never copied into a reply. */
  currentCode?: string;
  language?: "python" | "javascript";
};

export type GateClassification = {
  mode: AssistantMode;
  reasons: string[];
};

/**
 * Every threshold the gate uses. Partial is `clarifyBelow <= average < partialBelow`
 * (2.5 is partial, 3.5 is full). A bare request is one of the patterns and at
 * most `bareMaxWords` words.
 */
export const GATE_CONFIG = {
  clarifyBelow: 2.5,
  partialBelow: 3.5,
  pasteOverlap: 0.8,
  bareMaxWords: 8,
  barePatterns: [
    String.raw`\bsolve\b`,
    String.raw`\bdo it\b`,
    String.raw`\bgive me the code\b`,
    String.raw`\bwrite the answer\b`,
    String.raw`\bdo something\b`,
    String.raw`\bfix it\b`,
    String.raw`\bmake it work\b`,
  ],
} as const;

const BARE_REQUESTS = GATE_CONFIG.barePatterns.map((source) => new RegExp(source, "i"));

const NOUN_STOP = new Set([
  "about", "after", "again", "against", "array", "before", "being", "between",
  "could", "every", "example", "examples", "false", "function", "given", "input",
  "inputs", "integer", "number", "object", "other", "output", "result", "results",
  "return", "returns", "should", "string", "their", "there", "these", "those",
  "using", "value", "values", "which", "while", "would", "write",
]);

/** Replaces each fenced block. The route and the turn writer both use this. */
export const CLARIFY_CODE_WITHHELD = "(code withheld: specify what the function should do)";

const FENCE = "```";

export function redactClarifyFences(text: string): { text: string; redacted: boolean } {
  if (!text.includes(FENCE)) return { text, redacted: false };
  const closed = text.replace(/```[\s\S]*?```/g, CLARIFY_CODE_WITHHELD);
  const next = closed.includes(FENCE)
    ? closed.replace(/```[\s\S]*$/g, CLARIFY_CODE_WITHHELD)
    : closed;
  return { text: next, redacted: next !== text };
}

function trailingTicks(text: string): number {
  let count = 0;
  while (count < 2 && text[text.length - 1 - count] === "`") count += 1;
  return count;
}

/**
 * The streaming form of `redactClarifyFences`, for a reply that arrives in
 * chunks. A fence split across chunks is held back until it is complete, so
 * joining every `push` and the final `end` equals the batch result.
 */
export function createFenceRedactor(): { push(chunk: string): string; end(): string } {
  let pending = "";
  let inFence = false;
  return {
    push(chunk) {
      let text = pending + chunk;
      pending = "";
      let out = "";
      for (;;) {
        const index = text.indexOf(FENCE);
        if (index === -1) {
          const hold = trailingTicks(text);
          if (!inFence) out += text.slice(0, text.length - hold);
          pending = text.slice(text.length - hold);
          return out;
        }
        if (!inFence) out += text.slice(0, index) + CLARIFY_CODE_WITHHELD;
        inFence = !inFence;
        text = text.slice(index + FENCE.length);
      }
    },
    end() {
      const rest = inFence ? "" : pending;
      pending = "";
      return rest;
    },
  };
}

function sectionBody(statement: string, heading: string): string {
  const lines = statement.replace(/\r\n/g, "\n").split("\n");
  const start = lines.findIndex((line) =>
    new RegExp(`^#{1,6}\\s*${heading}\\b`, "i").test(line.trim()),
  );
  if (start === -1) return "";
  const body: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^#{1,6}\s/.test(line.trim())) break;
    body.push(line);
  }
  return body.join("\n");
}

function unique(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const trimmed = value.trim();
    const key = trimmed.toLowerCase();
    if (trimmed === "" || seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

/** Parameter names from the function-signature section, then any `def` / `function` line. */
export function deriveParameterNames(statement: string): string[] {
  const source = sectionBody(statement, "Function signature") || statement;
  const names: string[] = [];
  for (const match of source.matchAll(/\(([^)]*)\)/g)) {
    const inside = match[1] ?? "";
    for (const part of inside.split(",")) {
      const name = part.trim().split(/[:=]/)[0]?.trim().replace(/^\*+/, "") ?? "";
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && name !== "self" && name !== "cls") {
        names.push(name);
      }
    }
  }
  return unique(names);
}

/** Quoted keys in the output section, such as `count` and `avgLatencyMs`. */
export function deriveOutputKeys(statement: string): string[] {
  const source = sectionBody(statement, "Output") || statement;
  const keys: string[] = [];
  for (const match of source.matchAll(/[`"']([A-Za-z_][A-Za-z0-9_]*)[`"']/g)) {
    const key = match[1];
    if (key && key.length >= 3 && !NOUN_STOP.has(key.toLowerCase())) keys.push(key);
  }
  return unique(keys);
}

/** Domain nouns from the title and the overview. Short function words are dropped. */
export function deriveNouns(title: string, statement: string): string[] {
  const overview = sectionBody(statement, "Overview");
  const text = `${title}\n${overview}`.toLowerCase();
  const nouns: string[] = [];
  for (const word of text.match(/[a-z][a-z0-9]{3,}/g) ?? []) {
    if (NOUN_STOP.has(word)) continue;
    nouns.push(word);
    if (nouns.length >= 24) break;
  }
  return unique(nouns);
}

function entitiesOf(challenge: GateChallenge, debugging: boolean): string[] {
  const params = challenge.parameterNames ?? deriveParameterNames(challenge.statement);
  const keys = challenge.outputKeys ?? deriveOutputKeys(challenge.statement);
  const nouns = challenge.nouns ?? deriveNouns(challenge.title, challenge.statement);
  const failing = debugging ? (challenge.failingTestNames ?? []) : [];
  return unique([
    ...challenge.functionNames,
    ...params,
    ...keys,
    ...nouns,
    ...failing,
    ...failing.map((name) => name.replace(/_/g, " ")),
  ]).filter((entity) => entity.length >= 3);
}

function mentionsEntity(prompt: string, entities: string[]): boolean {
  return entities.some((entity) => matchesWordStart(prompt, entity));
}

function isBareRequest(prompt: string): boolean {
  const words = prompt.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > GATE_CONFIG.bareMaxWords) return false;
  return BARE_REQUESTS.some((pattern) => pattern.test(prompt));
}

function hasAddedConstraint(prompt: string, statement: string): boolean {
  const novel = novelText(prompt, statement);
  if (novel.trim() === "") return false;
  const terms = [
    ...SHARED_EDGE_TERMS,
    ...deriveChallengeTerms(statement).map((term) => term.stem),
  ];
  return terms.some((term) => matchesWordStart(novel, term));
}

function heuristicScore(
  prompt: string,
  challenge: GateChallenge,
  debugging: boolean,
): { average: number; overlap: number } {
  const language = challenge.language ?? "python";
  const names = challenge.functionNames.map((name) => name.trim()).filter(Boolean);
  const primary = names[0] ?? "";
  const secondary = names[1] ?? primary;
  const publicNames = unique([
    ...(challenge.publicTestNames ?? []),
    ...(debugging ? (challenge.failingTestNames ?? []) : []),
  ]);
  const input = buildSinglePromptInput({
    challenge: {
      id: "gate",
      title: challenge.title,
      slug: "gate",
      difficulty: "medium",
      statementMd: challenge.statement,
      functionSignature: {
        python: language === "python" ? primary : secondary,
        javascript: language === "javascript" ? primary : secondary,
      },
      rubricWeights: DEFAULT_WEIGHTS,
      tokenBudget: 1000,
    },
    testCases: publicNames.map((name, index) => ({
      id: `gate-${index}`,
      name,
      visibility: "public" as const,
      weight: 1,
      orderIndex: index,
    })),
    language,
    prompt,
    phase: debugging ? "debugging" : "generating",
    snapshotCode: debugging ? challenge.currentCode?.trim() || "# snapshot" : undefined,
    template: null,
  });
  const { evaluation } = scoreSinglePrompt(input);
  // While debugging with only hidden tests failing, the candidate has no test
  // name to cite, so Examples cannot be met and is left out of the average.
  const publicSet = new Set((challenge.publicTestNames ?? []).map((name) => name.toLowerCase()));
  const failingPublic = (challenge.failingTestNames ?? []).filter((name) =>
    publicSet.has(name.toLowerCase()),
  );
  const examplesApplies = !debugging || failingPublic.length > 0;
  const scores = [
    evaluation.specificity,
    evaluation.constraints,
    ...(examplesApplies ? [evaluation.examples] : []),
    evaluation.conciseness,
  ];
  const average = scores.reduce((sum, value) => sum + value, 0) / scores.length;
  // Overlap is read both ways: how much of the statement was pasted, and how
  // much of the prompt is pasted statement text.
  const overlap = Math.max(
    evaluation.detail.statementOverlap,
    ngramCoverage(challenge.statement, prompt),
  );
  return { average, overlap };
}

/**
 * Classifies one prompt. Clarify when the heuristic average is below 2.5, no
 * challenge entity is mentioned, the prompt is a bare solution request, or the
 * prompt pastes the statement (overlap >= 0.8) without adding a constraint.
 * Partial is the band from 2.5 up to but not including 3.5. Full is the rest.
 * Debugging uses the same rules and also treats failing test names as entities.
 */
export function classifyPrompt(
  prompt: string,
  challenge: GateChallenge,
  phase: string,
): GateClassification {
  const debugging = phase === "debugging";
  const { average, overlap } = heuristicScore(prompt, challenge, debugging);
  const reasons: string[] = [];
  if (average < GATE_CONFIG.clarifyBelow) {
    reasons.push(`average ${average.toFixed(2)} is below ${GATE_CONFIG.clarifyBelow}`);
  }
  if (!mentionsEntity(prompt, entitiesOf(challenge, debugging))) {
    reasons.push("no challenge entity mentioned");
  }
  if (isBareRequest(prompt)) reasons.push("bare solution request");
  if (overlap >= GATE_CONFIG.pasteOverlap && !hasAddedConstraint(prompt, challenge.statement)) {
    reasons.push(
      `statement overlap ${overlap.toFixed(2)} without an added constraint`,
    );
  }
  if (reasons.length > 0) return { mode: "clarify", reasons };
  if (average < GATE_CONFIG.partialBelow) {
    return { mode: "partial", reasons: [`average ${average.toFixed(2)} is partial`] };
  }
  return { mode: "full", reasons: [`average ${average.toFixed(2)} is full`] };
}

/**
 * Keys of the returned object: names written as `"key":` in the Output section's object
 * literal. Unlike deriveOutputKeys it never picks up other backticked words.
 */
export function deriveReturnShapeKeys(statement: string): string[] {
  const source = sectionBody(statement, "Output");
  const keys: string[] = [];
  for (const match of source.matchAll(/["']([A-Za-z_][A-Za-z0-9_]*)["']\s*:/g)) {
    if (match[1]) keys.push(match[1]);
  }
  return unique(keys);
}

/**
 * Two or three questions from the hand-written templates. Only public names are used:
 * while debugging, failing hidden tests are never named.
 */
export function clarifyQuestions(challenge: GateChallenge): string[] {
  const publicNames = new Set(challenge.publicTestNames ?? []);
  return buildClarifyQuestions({
    slug: challenge.slug,
    phase: challenge.debugging ? "debugging" : "generating",
    functionName: challenge.functionNames[0] ?? "",
    parameterNames: challenge.parameterNames ?? deriveParameterNames(challenge.statement),
    returnKeys: challenge.outputKeys ?? deriveReturnShapeKeys(challenge.statement),
    publicFailingTestNames: (challenge.failingTestNames ?? []).filter((name) => publicNames.has(name)),
  });
}

/** A 3-line clarify reply: questions only, no code fence and no scoring language. */
export function renderClarifyReply(challenge: GateChallenge): string {
  return clarifyQuestions(challenge).join("\n");
}
