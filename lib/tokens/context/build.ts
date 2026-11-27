import { createHash } from "node:crypto";
import { buildSystemPrompt } from "@/lib/ai/prompts";
import { countMessages } from "../estimate";
import { TECHNIQUES } from "../techniques";
import type {
  ChallengeInput,
  CodeLang,
  ContextBreakdown,
  ContextDraft,
  ContextSummary,
  Message,
  ProviderName,
  RunSummary,
  TechniqueEnv,
  TechniqueFlags,
  TurnInput,
} from "../types";
import {
  computeBreakdown,
  DEBUG_CONTEXT_MARKER,
  DEBUG_LINE,
  describeFailingTests,
  EDITOR_CONTEXT_MARKER,
  renderFullCode,
  renderMessages,
} from "./format";

export type BuildContextInput = {
  session: {
    phase: string;
    language: CodeLang;
    /** The code last sent to the model, null before the first request. */
    lastCodeSent: string | null;
    contextSummary: ContextSummary | null;
  };
  challenge: ChallengeInput;
  /** Finished turns, oldest first. */
  turns: TurnInput[];
  currentCode: string;
  lastRun: RunSummary | null;
  prompt: string;
  flags: TechniqueFlags;
  provider: ProviderName;
};

export type BuiltContext = {
  messages: Message[];
  techniques: string[];
  contextBreakdown: ContextBreakdown;
  rawBreakdown: ContextBreakdown;
  /** Prompt-side tokens a naive full-history request would cost. */
  rawTokensEstimated: number;
  /** Prompt-side tokens of `messages`. */
  promptTokensEstimated: number;
  notes: string[];
  /** The naive request, for tests and the admin view. */
  rawMessages: Message[];
  /** The code to store as "last sent" once the request succeeds. Null when there was none. */
  codeSent: string | null;
  summaryUsed: ContextSummary | null;
};

export function hashCode(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

/**
 * The naive request: the system prompt, every earlier prompt with its full
 * reply (code included), the full current code, the latest run, and the new
 * prompt. This is the baseline all savings are measured against.
 */
export function buildNaiveDraft(input: BuildContextInput): ContextDraft {
  const debugging = input.session.phase === "debugging";
  const history: Message[] = [];
  for (const turn of input.turns) {
    history.push({ role: "user", content: turn.prompt });
    history.push({ role: "assistant", content: turn.responseText });
  }
  return {
    system: buildSystemPrompt(input.challenge, input.session.language),
    history,
    codeBlock:
      input.currentCode.trim().length > 0
        ? renderFullCode(input.currentCode, input.session.language)
        : undefined,
    failingSummary: input.lastRun ? describeFailingTests(input.lastRun) : undefined,
    userPrompt: input.prompt,
    contextMarker: debugging ? DEBUG_CONTEXT_MARKER : EDITOR_CONTEXT_MARKER,
    contextLine: debugging ? DEBUG_LINE : undefined,
    notes: [],
    techniques: [],
    cacheSystem: false,
  };
}

/**
 * Builds the request and its naive counterpart. Techniques apply in order,
 * stable_prefix, code_elision, rolling_summary, diff_context, each only when
 * its flag is on. With every flag off, `messages` equals `rawMessages`.
 * Pure: summaries come from the stored value or are built extractively.
 */
export function buildContext(input: BuildContextInput): BuiltContext {
  const naive = buildNaiveDraft(input);
  const rawMessages = renderMessages(naive);
  const rawBreakdown = computeBreakdown(naive, rawMessages);

  const env: TechniqueEnv = {
    flags: input.flags,
    provider: input.provider,
    language: input.session.language,
    turns: input.turns,
    currentCode: input.currentCode,
    lastCodeSent: input.session.lastCodeSent,
    storedSummary: input.session.contextSummary,
  };
  let draft = naive;
  for (const technique of TECHNIQUES) {
    if (input.flags[technique.key]) draft = technique.apply(draft, env);
  }

  const messages = renderMessages(draft);
  const contextBreakdown = computeBreakdown(draft, messages);
  return {
    messages,
    techniques: draft.techniques,
    contextBreakdown,
    rawBreakdown,
    rawTokensEstimated: countMessages(rawMessages),
    promptTokensEstimated: countMessages(messages),
    notes: draft.notes,
    rawMessages,
    codeSent: input.currentCode.trim().length > 0 ? input.currentCode : null,
    summaryUsed: draft.usedSummary ?? null,
  };
}
