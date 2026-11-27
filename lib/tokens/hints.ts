import { SHARED_EDGE_TERMS } from "@/lib/scoring/heuristics";
import { matchesWordStart } from "@/lib/scoring/text";
import { countTokens } from "./estimate";

/**
 * Pre-send efficiency hints. Pure and browser-safe: no Node APIs, so the
 * composer can run it on every keystroke (debounced).
 */

export type HintCode =
  | "statement_repeat"
  | "code_paste"
  | "near_duplicate"
  | "vague"
  | "oversized";

export type Hint = {
  code: HintCode;
  severity: "info" | "warn";
  title: string;
  detail: string;
  /** Tokens the prompt could shed. 0 when the hint is about clarity, not size. */
  estimatedWaste: number;
  fix?: { kind: "replace"; text: string; removedTokens: number };
};

export type PriorPromptInfo = {
  text: string;
  passed?: number;
  total?: number;
};

export type AnalyzeInput = {
  prompt: string;
  statementMd: string;
  currentCode: string;
  priorPrompts: PriorPromptInfo[];
  phase: string;
  lastRunSummary: { publicFailing: string[]; passedCount: number; totalCount: number } | null;
  /** Edge-case terms and code identifiers are matched against the prompt. */
  edgeTerms?: readonly string[];
};

export const MAX_HINTS = 3;
export const STATEMENT_NGRAM = 8;
export const STATEMENT_OVERLAP_RATIO = 0.4;
export const CODE_PASTE_MIN_LINES = 5;
export const NEAR_DUPLICATE_JACCARD = 0.9;
export const VAGUE_MAX_TOKENS = 25;
export const OVERSIZED_TOKENS = 600;

function words(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9_]+/g) ?? [];
}

function ngrams(list: string[], size: number): Set<string> {
  const out = new Set<string>();
  for (let index = 0; index + size <= list.length; index += 1) {
    out.add(list.slice(index, index + size).join(" "));
  }
  return out;
}

/** Positions of `list` covered by an n-gram that also occurs in `reference`. */
function coveredPositions(list: string[], reference: Set<string>, size: number): Set<number> {
  const covered = new Set<number>();
  for (let index = 0; index + size <= list.length; index += 1) {
    if (reference.has(list.slice(index, index + size).join(" "))) {
      for (let offset = 0; offset < size; offset += 1) covered.add(index + offset);
    }
  }
  return covered;
}

function splitSentences(text: string): string[] {
  return text.match(/[^.!?\n]+[.!?]*\s*|\n+/g) ?? [text];
}

function statementRepeat(input: AnalyzeInput): Hint | null {
  const promptWords = words(input.prompt);
  if (promptWords.length < STATEMENT_NGRAM) return null;
  const statement = ngrams(words(input.statementMd), STATEMENT_NGRAM);
  const covered = coveredPositions(promptWords, statement, STATEMENT_NGRAM);
  if (covered.size / promptWords.length < STATEMENT_OVERLAP_RATIO) return null;

  // Remove every sentence that is mostly statement text.
  const kept: string[] = [];
  const removed: string[] = [];
  for (const sentence of splitSentences(input.prompt)) {
    const sentenceWords = words(sentence);
    if (sentenceWords.length === 0) {
      kept.push(sentence);
      continue;
    }
    const hit = coveredPositions(sentenceWords, statement, STATEMENT_NGRAM).size;
    (hit / sentenceWords.length >= 0.6 ? removed : kept).push(sentence);
  }
  const trimmed = kept.join("").replace(/\n{3,}/g, "\n\n").trim();
  const removedTokens = Math.max(0, countTokens(input.prompt) - countTokens(trimmed));
  const waste = removedTokens > 0 ? removedTokens : countTokens(removed.join(""));
  return {
    code: "statement_repeat",
    severity: "warn",
    title: "Repeats the problem statement",
    detail: `Repeats ${waste} tokens of the problem statement. The assistant already has it.`,
    estimatedWaste: waste,
    ...(removedTokens > 0 && trimmed.length > 0
      ? { fix: { kind: "replace" as const, text: trimmed, removedTokens } }
      : {}),
  };
}

function codePaste(input: AnalyzeInput): Hint | null {
  const codeLines = new Set(
    input.currentCode
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0),
  );
  if (codeLines.size === 0) return null;
  const lines = input.prompt.split(/\r?\n/);
  const matching = lines.filter((line) => {
    const trimmed = line.trim();
    return trimmed.length > 0 && codeLines.has(trimmed);
  });
  if (matching.length < CODE_PASTE_MIN_LINES) return null;
  const keptText = lines
    .filter((line) => !codeLines.has(line.trim()) || line.trim().length === 0)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const removedTokens = Math.max(0, countTokens(input.prompt) - countTokens(keptText));
  return {
    code: "code_paste",
    severity: "warn",
    title: "Pasted code is already sent",
    detail: `Pasted ${matching.length} lines already in the editor. Your current code is sent automatically (only changed regions).`,
    estimatedWaste: removedTokens,
    ...(keptText.length > 0
      ? { fix: { kind: "replace" as const, text: keptText, removedTokens } }
      : {}),
  };
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let shared = 0;
  for (const item of a) if (b.has(item)) shared += 1;
  return shared / (a.size + b.size - shared);
}

function nearDuplicate(input: AnalyzeInput): Hint | null {
  const current = new Set(words(input.prompt));
  if (current.size < 3) return null;
  for (let index = input.priorPrompts.length - 1; index >= 0; index -= 1) {
    const prior = input.priorPrompts[index];
    if (!prior || jaccard(current, new Set(words(prior.text))) <= NEAR_DUPLICATE_JACCARD) continue;
    const reached =
      prior.passed !== undefined && prior.total !== undefined
        ? `, which reached ${prior.passed}/${prior.total}`
        : "";
    return {
      code: "near_duplicate",
      severity: "warn",
      title: "Nearly identical to an earlier prompt",
      detail: `Nearly identical to prompt ${index + 1}${reached}. Say what should change.`,
      estimatedWaste: countTokens(input.prompt),
    };
  }
  return null;
}

function codeIdentifiers(code: string): Set<string> {
  const out = new Set<string>();
  for (const match of code.matchAll(/[A-Za-z_][A-Za-z0-9_]{3,}/g)) out.add(match[0].toLowerCase());
  return out;
}

function vague(input: AnalyzeInput): Hint | null {
  const tokens = countTokens(input.prompt);
  if (input.prompt.trim().length === 0 || tokens >= VAGUE_MAX_TOKENS) return null;
  const lower = input.prompt.toLowerCase();
  const testNames = input.lastRunSummary?.publicFailing ?? [];
  if (testNames.some((name) => name.length > 0 && lower.includes(name.toLowerCase()))) return null;
  const edgeTerms = input.edgeTerms ?? SHARED_EDGE_TERMS;
  if (edgeTerms.some((term) => matchesWordStart(input.prompt, term))) return null;
  const identifiers = codeIdentifiers(input.currentCode);
  if (words(input.prompt).some((word) => word.length >= 4 && identifiers.has(word))) return null;
  return {
    code: "vague",
    severity: "info",
    title: "Short prompt without constraints",
    detail:
      "Short prompt without constraints. Name a failing test or the expected behaviour to avoid extra turns.",
    estimatedWaste: 0,
  };
}

function oversized(input: AnalyzeInput): Hint | null {
  const tokens = countTokens(input.prompt);
  if (tokens <= OVERSIZED_TOKENS) return null;
  return {
    code: "oversized",
    severity: "info",
    title: "Long prompt",
    detail: `Long prompt (${tokens} tokens). Keep the request and the constraint list.`,
    estimatedWaste: tokens - OVERSIZED_TOKENS,
  };
}

/** At most 3 hints, warnings first. An empty prompt gets none. */
export function analyzePrompt(input: AnalyzeInput): Hint[] {
  if (input.prompt.trim().length === 0) return [];
  const hints = [
    statementRepeat(input),
    codePaste(input),
    nearDuplicate(input),
    vague(input),
    oversized(input),
  ].filter((hint): hint is Hint => hint !== null);
  const rank = (hint: Hint) => (hint.severity === "warn" ? 0 : 1);
  return hints.sort((a, b) => rank(a) - rank(b)).slice(0, MAX_HINTS);
}
