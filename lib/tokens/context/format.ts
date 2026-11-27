import { redactCodeBlocks } from "@/lib/ai/extract";
import { countMessages, countTokens } from "../estimate";
import type {
  CodeLang,
  ContextBreakdown,
  ContextDraft,
  ContextSummary,
  Message,
  RunSummary,
} from "../types";

export const EDITOR_CONTEXT_MARKER = "[Editor context]";
export const DEBUG_CONTEXT_MARKER = "[Debug context]";

/** Lives in the final context block, never in the system prompt (which must stay byte-identical). */
export const DEBUG_LINE =
  "A defect was introduced into the current code. Help locate and fix it with a minimal change; do not rewrite from scratch.";

export const CODE_ELISION_NOTE = "[code omitted — current code is provided below]";
export const DIFF_FOOTER =
  "Only changed regions are shown; unchanged code is as previously provided.";
export const EXPLANATION_LIMIT = 240;

export function renderFullCode(code: string, language: CodeLang): string {
  return ["Current code in the editor:", `\`\`\`${language}`, code.trimEnd(), "```"].join(
    "\n",
  );
}

export function renderDiffCode(diff: string): string {
  return [
    "Changes since the code last sent (unified diff):",
    "```diff",
    diff.trimEnd(),
    "```",
    DIFF_FOOTER,
  ].join("\n");
}

export function renderNoChange(): string {
  return "Current code is unchanged since it was last sent.";
}

/** Public names and counts only. Never hidden names, inputs, or expected values. */
export function describeFailingTests(summary: RunSummary): string {
  const lines = [
    `Latest run: ${summary.passedCount} of ${summary.totalCount} tests passed.`,
  ];
  if (summary.publicFailing.length > 0) {
    lines.push("Failing public tests:");
    for (const name of summary.publicFailing) lines.push(`- ${name}`);
  }
  lines.push(
    summary.hiddenFailing === 0
      ? "No hidden tests failing."
      : `${summary.hiddenFailing} hidden ${summary.hiddenFailing === 1 ? "test" : "tests"} failing.`,
  );
  return lines.join("\n");
}

export function renderSummary(summary: ContextSummary): string {
  const list = (items: string[]) => (items.length > 0 ? items.join(" | ") : "none");
  return `Session summary (turns 0-${summary.upToTurnIndex}): Goal: ${summary.goal}; Decisions: ${list(summary.decisions)}; Open failures: ${list(summary.openFailures)}; Constraints: ${list(summary.constraints)}.`;
}

/** Strips code from an earlier assistant reply and trims its explanation. */
export function elideAssistantReply(text: string): string {
  const hadCode = redactCodeBlocks(text, "\u0000").includes("\u0000");
  const prose = redactCodeBlocks(text, "").replace(/\n{3,}/g, "\n\n").trim();
  const clipped =
    prose.length > EXPLANATION_LIMIT ? `${prose.slice(0, EXPLANATION_LIMIT).trimEnd()}…` : prose;
  if (!hadCode) return clipped;
  return clipped.length > 0 ? `${clipped}\n\n${CODE_ELISION_NOTE}` : CODE_ELISION_NOTE;
}

function finalUserContent(draft: ContextDraft): string {
  const parts = [draft.contextLine, draft.codeBlock, draft.failingSummary].filter(
    (part): part is string => typeof part === "string" && part.length > 0,
  );
  if (parts.length === 0) return draft.userPrompt;
  return `${draft.userPrompt}\n\n${draft.contextMarker}\n${parts.join("\n")}`;
}

/** The exact messages sent to the model. */
export function renderMessages(draft: ContextDraft): Message[] {
  const messages: Message[] = [
    draft.cacheSystem
      ? { role: "system", content: draft.system, cache: true }
      : { role: "system", content: draft.system },
  ];
  if (draft.summary) messages.push({ role: "user", content: draft.summary });
  messages.push(...draft.history);
  messages.push({ role: "user", content: finalUserContent(draft) });
  return messages;
}

/**
 * Splits the request into sections that sum to the total. Framing overhead and
 * the failing-test summary fall into `prompt`, which is the residual.
 */
export function computeBreakdown(draft: ContextDraft, messages: Message[]): ContextBreakdown {
  const total = countMessages(messages);
  const system = countMessages([{ role: "system", content: draft.system }]);
  const summary = draft.summary
    ? countMessages([{ role: "user", content: draft.summary }])
    : 0;
  const history = countMessages(draft.history);
  const code = draft.codeBlock ? countTokens(draft.codeBlock) : 0;
  const prompt = Math.max(0, total - system - summary - history - code);
  return { system, summary, history, code, prompt, total: system + summary + history + code + prompt };
}

export type ParsedContext = {
  /** What the candidate typed, before the context block. */
  prompt: string;
  debugging: boolean;
  failingPublic: string[];
};

/** For the mock model: splits a user message into the prompt and its context block. */
export function parseContextBlock(text: string): ParsedContext {
  for (const [marker, debugging] of [
    [DEBUG_CONTEXT_MARKER, true],
    [EDITOR_CONTEXT_MARKER, false],
  ] as const) {
    const at = text.lastIndexOf(`\n\n${marker}\n`);
    if (at < 0) continue;
    const failingPublic: string[] = [];
    let inFailing = false;
    for (const line of text.slice(at + 2).split(/\r?\n/)) {
      if (line === "Failing public tests:") {
        inFailing = true;
        continue;
      }
      if (inFailing && line.startsWith("- ")) failingPublic.push(line.slice(2));
      else inFailing = false;
    }
    return { prompt: text.slice(0, at), debugging, failingPublic };
  }
  return { prompt: text, debugging: false, failingPublic: [] };
}
