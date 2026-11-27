import { countTokens } from "@/lib/tokens/estimate";
import type { ScoringInput } from "./types";
import {
  jaccard,
  joinNames,
  matchesWordStart,
  ngramCoverage,
  novelText,
  oneDecimal,
  plural,
  whichPrompts,
} from "./text";

/** Edge-case words every challenge shares. Matched at the start of a word. */
export const SHARED_EDGE_TERMS = [
  "empty",
  "invalid",
  "malformed",
  "boundary",
  "negative",
  "capacity",
  "duplicate",
  "touching",
  "round",
  "sort",
  "order",
  "evict",
  "missing",
  "timeout",
  "large",
] as const;

const STOPWORDS = new Set([
  "about", "after", "again", "against", "before", "being", "between", "cache", "change", "changes",
  "doesn", "during", "either", "every", "exist", "existing", "first", "found", "gives", "given",
  "input", "inputs", "keeps", "later", "never", "other", "output", "result", "results", "return",
  "returns", "should", "since", "still", "stored", "their", "there", "these", "those", "which",
  "while", "whose", "would", "value", "values", "number", "numbers", "function", "string", "strings",
  "stays", "stay", "treat", "treated", "uses", "using", "where", "within", "without",
]);

const STEM_LENGTH = 5;
const MAX_CHALLENGE_TERMS = 12;

export type ChallengeTerm = { stem: string; word: string };

/** The text under an "Edge cases" heading, up to the next heading. Empty when there is none. */
export function edgeCasesSection(statementMd: string): string {
  const lines = statementMd.replace(/\r\n/g, "\n").split("\n");
  const start = lines.findIndex((line) => /^#{1,6}\s*edge cases?\b/i.test(line.trim()));
  if (start === -1) return "";
  const body: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^#{1,6}\s/.test(line.trim())) break;
    body.push(line);
  }
  return body.join("\n");
}

/**
 * Words that describe this challenge's edge cases, read from the statement's
 * Edge cases section. Each is reduced to a 5-letter stem so "evicted" and
 * "eviction" count as one term, and stems that a shared term already covers
 * are dropped.
 */
export function deriveChallengeTerms(statementMd: string): ChallengeTerm[] {
  const section = edgeCasesSection(statementMd).replace(/`[^`]*`/g, " ").toLowerCase();
  const found = new Map<string, string>();
  for (const word of section.match(/[a-z]{5,}/g) ?? []) {
    if (STOPWORDS.has(word)) continue;
    const stem = word.slice(0, STEM_LENGTH);
    const covered = SHARED_EDGE_TERMS.some(
      (term) => term.startsWith(stem) || stem.startsWith(term.slice(0, STEM_LENGTH)),
    );
    if (covered || found.has(stem)) continue;
    found.set(stem, word);
  }
  return [...found.entries()]
    .slice(0, MAX_CHALLENGE_TERMS)
    .map(([stem, word]) => ({ stem, word }));
}

export type PromptEvaluation = {
  /** 1-based position among all of the session's prompts. */
  index: number;
  tokens: number;
  /** Each criterion is an integer from 0 to 5. */
  specificity: number;
  constraints: number;
  examples: number;
  conciseness: number;
  detail: {
    namedFunction: boolean;
    namedLanguageOrType: boolean;
    statedOutput: boolean;
    edgeTerms: string[];
    namedPublicTest: boolean;
    hasExample: boolean;
    /** Share of the statement's phrases that the prompt repeats, 0 to 1. */
    statementOverlap: number;
    pastedStatement: boolean;
    /** The earlier prompt (1-based) this one nearly repeats, or null. */
    repeatOf: number | null;
    repeatSimilarity: number | null;
    /** Debugging-phase prompts are judged on locating the defect, not on the entry function. */
    debugging: boolean;
    namedFailingTest: boolean;
    quotedCode: boolean;
    namedArea: boolean;
  };
  /** How the assistant answered this prompt, when the turn recorded it. */
  assistantMode: "clarify" | "partial" | "full" | null;
};

export type PromptEvaluationSet = {
  prompts: PromptEvaluation[];
  /** Average of each criterion across prompts, 0 to 5. All 0 with no prompts. */
  averages: Record<CriterionKey, number>;
  functionNames: string[];
  challengeTerms: ChallengeTerm[];
};

export type CriterionKey = "specificity" | "constraints" | "examples" | "conciseness";
export const CRITERION_KEYS: readonly CriterionKey[] = [
  "specificity",
  "constraints",
  "examples",
  "conciseness",
];

const TYPE_OR_LANGUAGE =
  /\b(python|py|javascript|js|node(\.js)?|typescript|list|array|dict|dictionary|object|map|tuple|string|int|integer|integers|number|boolean|bool|float|set)\b/i;
const OUTPUT_VERBS = /\b(return|returns|returning|output|outputs|result|results)\b/i;
const EXAMPLE_SHAPE = /->|=>|→|\bexpected\b|[[{][^\]}\n]*[\d"'][^\]}\n]*[\]}]/i;

const PASTE_COVERAGE = 0.6;
const QUOTE_MIN_LENGTH = 8;
const NON_AREA_WORDS = new Set([
  "return", "returns", "self", "none", "true", "false", "null", "undefined", "else", "elif", "while",
  "continue", "break", "const", "this", "from", "import", "range", "print", "length", "len", "def",
  "function", "class", "with", "pass", "lambda", "type", "list", "dict", "string", "number",
]);

/** The code the candidate was looking at: the latest finished run at or before the prompt. */
function snapshotBefore(input: ScoringInput, at: Date): ScoringInput["runs"][number] | null {
  let found: ScoringInput["runs"][number] | null = null;
  for (const run of input.runs) {
    if (run.createdAt.getTime() <= at.getTime() && run.code !== "") found = run;
  }
  return found;
}

function codeIdentifiers(code: string): Set<string> {
  const names = new Set<string>();
  for (const match of code.matchAll(/[A-Za-z_][A-Za-z0-9_]{3,}/g)) {
    const word = match[0].toLowerCase();
    if (!NON_AREA_WORDS.has(word)) names.add(word);
  }
  return names;
}
const REPEAT_SIMILARITY = 0.9;
const EDGE_SCORE = [0, 2, 3, 4, 5] as const;

function conciseBase(tokens: number): number {
  if (tokens < 40) return 2;
  if (tokens <= 400) return 5;
  if (tokens <= 800) return 3;
  return 1;
}

/** Scores every prompt on the four heuristic criteria. Pure and deterministic. */
export function evaluatePrompts(input: ScoringInput): PromptEvaluationSet {
  const { session, challenge } = input;
  const functionNames = [
    challenge.functionSignature[session.language],
    ...(session.language === "python"
      ? [challenge.functionSignature.javascript]
      : [challenge.functionSignature.python]),
  ].filter((name, index, list) => name !== "" && list.indexOf(name) === index);
  const publicNames = input.testCases
    .filter((test) => test.visibility === "public")
    .map((test) => test.name.toLowerCase());
  const challengeTerms = deriveChallengeTerms(challenge.statementMd);

  const prompts: PromptEvaluation[] = [];
  input.turns.forEach((turn, position) => {
    const statementOverlap = ngramCoverage(turn.prompt, challenge.statementMd);
    const pastedStatement = statementOverlap >= PASTE_COVERAGE;
    // Text copied from the statement earns no credit for what the candidate said.
    const text = pastedStatement ? novelText(turn.prompt, challenge.statementMd) : turn.prompt;
    const lower = text.toLowerCase();

    const namedFunction = functionNames.some((name) => matchesWordStart(text, name));
    const namedLanguageOrType = TYPE_OR_LANGUAGE.test(text);
    const statedOutput = OUTPUT_VERBS.test(text);
    const debugging = turn.phase === "debugging";
    const snapshot = debugging ? snapshotBefore(input, turn.createdAt) : null;
    const snapshotCode = snapshot?.code ?? "";
    const namedFailingTest =
      debugging &&
      (snapshot?.results ?? []).some(
        (result) =>
          result.visibility === "public" &&
          !result.passed &&
          (lower.includes(result.name.toLowerCase()) ||
            lower.includes(result.name.toLowerCase().replace(/_/g, " "))),
      );
    const quotedCode =
      debugging &&
      snapshotCode
        .split(/\r?\n/)
        .map((line) => line.trim())
        .some((line) => line.length >= QUOTE_MIN_LENGTH && text.includes(line));
    const identifiers = debugging ? codeIdentifiers(snapshotCode) : new Set<string>();
    const namedArea =
      debugging &&
      ((input.injectedTemplate?.localizationKeywords ?? []).some((keyword) =>
        matchesWordStart(text, keyword),
      ) ||
        (lower.match(/[a-z_][a-z0-9_]{3,}/g) ?? []).some((word) => identifiers.has(word)));
    // While debugging, specificity is about locating the defect: a failing
    // public test or a quoted line (+3) and the suspected area (+2).
    const specificity = debugging
      ? (namedFailingTest || quotedCode ? 3 : 0) + (namedArea ? 2 : 0)
      : (namedFunction ? 2 : 0) + (namedLanguageOrType ? 1 : 0) + (statedOutput ? 2 : 0);

    const edgeTerms = [
      ...SHARED_EDGE_TERMS.filter((term) => matchesWordStart(text, term)),
      ...challengeTerms
        .filter((term) => matchesWordStart(text, term.stem))
        .map((term) => term.word),
    ];
    const distinctEdge = new Set(edgeTerms).size;
    const constraints = EDGE_SCORE[Math.min(distinctEdge, 4)] as number;

    const namedPublicTest = publicNames.some(
      (name) => lower.includes(name) || lower.includes(name.replace(/_/g, " ")),
    );
    const hasExample = EXAMPLE_SHAPE.test(text);
    const examples = (namedPublicTest ? 3 : 0) + (hasExample ? 2 : 0);

    const tokens = countTokens(turn.prompt);
    let repeatOf: number | null = null;
    let repeatSimilarity: number | null = null;
    for (let earlier = 0; earlier < position; earlier += 1) {
      const previous = input.turns[earlier];
      if (!previous) continue;
      const similarity = jaccard(turn.prompt, previous.prompt);
      if (similarity > REPEAT_SIMILARITY && (repeatSimilarity === null || similarity > repeatSimilarity)) {
        repeatOf = earlier + 1;
        repeatSimilarity = similarity;
      }
    }
    const conciseness = Math.max(
      0,
      conciseBase(tokens) - (pastedStatement ? 2 : 0) - (repeatOf !== null ? 2 : 0),
    );

    prompts.push({
      index: position + 1,
      tokens,
      specificity,
      constraints,
      examples,
      conciseness,
      detail: {
        namedFunction,
        namedLanguageOrType,
        statedOutput,
        edgeTerms,
        namedPublicTest,
        hasExample,
        statementOverlap,
        pastedStatement,
        repeatOf,
        repeatSimilarity,
        debugging,
        namedFailingTest,
        quotedCode,
        namedArea,
      },
      assistantMode: turn.assistantMode ?? null,
    });
  });

  const average = (key: CriterionKey) =>
    prompts.length === 0 ? 0 : prompts.reduce((sum, prompt) => sum + prompt[key], 0) / prompts.length;
  return {
    prompts,
    averages: {
      specificity: average("specificity"),
      constraints: average("constraints"),
      examples: average("examples"),
      conciseness: average("conciseness"),
    },
    functionNames,
    challengeTerms,
  };
}

/**
 * The evidence sentence for each heuristic criterion. Every sentence carries
 * the average, the prompt count, and the names or counts behind it.
 */
export function heuristicEvidence(
  evaluation: PromptEvaluationSet,
): Record<CriterionKey, string> {
  const { prompts, averages } = evaluation;
  const total = prompts.length;
  const pasted = prompts.filter((prompt) => prompt.detail.pastedStatement).map((prompt) => prompt.index);
  const lead = (key: CriterionKey) =>
    `Average ${oneDecimal(averages[key])}/5 across ${plural(total, "prompt")}.${
      key !== "conciseness" && pasted.length > 0
        ? ` Statement text pasted into ${whichPrompts(pasted, total)} earned no credit.`
        : ""
    }`;
  const indicesWhere = (test: (prompt: PromptEvaluation) => boolean) =>
    prompts.filter(test).map((prompt) => prompt.index);
  const functionName = evaluation.functionNames[0] ?? "the entry function";

  const generation = prompts.filter((prompt) => !prompt.detail.debugging);
  const debuggingPrompts = prompts.filter((prompt) => prompt.detail.debugging);
  const generationNote = `Named ${functionName} in ${whichPrompts(
    indicesWhere((prompt) => !prompt.detail.debugging && prompt.detail.namedFunction),
    generation.length,
  )}; named a language or return type in ${whichPrompts(
    indicesWhere((prompt) => !prompt.detail.debugging && prompt.detail.namedLanguageOrType),
    generation.length,
  )}; stated the output in ${whichPrompts(
    indicesWhere((prompt) => !prompt.detail.debugging && prompt.detail.statedOutput),
    generation.length,
  )}.`;
  const debuggingNote = `Debugging: named a failing public test or quoted a line of the code in ${whichPrompts(
    indicesWhere((prompt) => prompt.detail.namedFailingTest || prompt.detail.quotedCode),
    debuggingPrompts.length,
  )}; named the suspected area in ${whichPrompts(
    indicesWhere((prompt) => prompt.detail.namedArea),
    debuggingPrompts.length,
  )}.`;
  const clarifyCount = prompts.filter((prompt) => prompt.assistantMode === "clarify").length;
  const clarifyNote =
    clarifyCount > 0
      ? ` ${clarifyCount} of ${total} prompts answered with clarifying questions.`
      : "";
  const specificity = `${lead("specificity")} ${[
    ...(generation.length > 0 || debuggingPrompts.length === 0 ? [generationNote] : []),
    ...(debuggingPrompts.length > 0 ? [debuggingNote] : []),
  ].join(" ")}${clarifyNote}`;

  const allTerms = [...new Set(prompts.flatMap((prompt) => prompt.detail.edgeTerms))];
  const best = prompts.reduce<PromptEvaluation | null>(
    (top, prompt) =>
      top === null ||
      new Set(prompt.detail.edgeTerms).size > new Set(top.detail.edgeTerms).size
        ? prompt
        : top,
    null,
  );
  const constraints =
    allTerms.length === 0
      ? `${lead("constraints")} 0 edge-case terms (such as ${joinNames(
          ["empty", "capacity", "boundary"],
        )}) appeared in ${plural(total, "prompt")}.`
      : `${lead("constraints")} Edge-case terms used: ${allTerms.join(", ")} (${
          allTerms.length
        } distinct); the best prompt, ${best ? `prompt ${best.index}` : "none"}, used ${
          best ? new Set(best.detail.edgeTerms).size : 0
        }.`;

  const examples = `${lead("examples")} Referenced a public test by name in ${whichPrompts(
    indicesWhere((prompt) => prompt.detail.namedPublicTest),
    total,
  )}; gave an input-to-output example in ${whichPrompts(
    indicesWhere((prompt) => prompt.detail.hasExample),
    total,
  )}.`;

  const lengths = prompts.map((prompt) => prompt.tokens);
  const penalties: string[] = [];
  for (const prompt of prompts) {
    if (prompt.detail.pastedStatement) {
      penalties.push(
        `prompt ${prompt.index} repeated ${Math.round(prompt.detail.statementOverlap * 100)}% of the statement (-2)`,
      );
    }
    if (prompt.detail.repeatOf !== null) {
      penalties.push(
        `prompt ${prompt.index} repeated prompt ${prompt.detail.repeatOf} (similarity ${(
          prompt.detail.repeatSimilarity ?? 0
        ).toFixed(2)}, -2)`,
      );
    }
  }
  const minTokens = lengths.length === 0 ? 0 : Math.min(...lengths);
  const maxTokens = lengths.length === 0 ? 0 : Math.max(...lengths);
  const conciseness = `${lead("conciseness")} Prompt lengths ran ${minTokens} to ${maxTokens} tokens (full marks at 40 to 400).${
    penalties.length > 0 ? ` Penalties: ${penalties.join("; ")}.` : ""
  }`;

  return { specificity, constraints, examples, conciseness };
}
