import type { SystemModelMessage } from "ai";
import type { ChatMessage } from "@/lib/tokens/estimate";
import type { RunSummary } from "@/lib/tokens/types";
import { extractCode, type CodeLanguage } from "./extract";

export type PromptChallenge = {
  title: string;
  statementMd: string;
  functionSignature: Record<CodeLanguage, string>;
};

export type PriorTurn = {
  prompt: string;
  responseText: string;
};

/**
 * What the candidate may know about the latest run: public test names and a
 * count of hidden failures. Never hidden names, inputs, or expected values.
 */
export type FailingSummary = RunSummary;

const LANGUAGE_LABEL: Record<CodeLanguage, string> = {
  python: "Python",
  javascript: "JavaScript",
};

/**
 * The signature line comes from the statement's "Function signature" section.
 * If that section is missing, fall back to the bare entry name.
 */
export function getEntrySignature(
  statementMd: string,
  language: CodeLanguage,
  entryName: string,
): string {
  const start = statementMd.indexOf("## Function signature");
  if (start >= 0) {
    const rest = statementMd.slice(start + "## Function signature".length);
    const end = rest.search(/\n## /);
    const section = end >= 0 ? rest.slice(0, end) : rest;
    const signature = extractCode(section, language);
    if (signature) return signature.split("\n")[0] ?? signature;
  }
  return `${entryName}(...)`;
}

/**
 * Byte-identical for a given challenge and language: no timestamps, ids,
 * counters, or phase-dependent lines, so the provider can cache it. Anything
 * dynamic, including the debugging line, goes in the final context block.
 * Only the public statement is included.
 */
export function buildSystemPrompt(
  challenge: PromptChallenge,
  language: CodeLanguage,
): string {
  const entryName = challenge.functionSignature[language];
  const signature = getEntrySignature(
    challenge.statementMd,
    language,
    entryName,
  );
  const label = LANGUAGE_LABEL[language];
  return [
    `You are a senior ${label} engineer helping a candidate implement one function for a timed coding challenge.`,
    "",
    "Output contract:",
    `- Respond with a brief explanation of at most 3 sentences, then exactly one fenced code block in ${language} defining the entry function \`${entryName}\` with signature \`${signature}\`.`,
    "- No main guard, no prints, no extra files, no tests.",
    "- Always return the complete function, including imports, even for a small change.",
    "- A final \"[Editor context]\" or \"[Debug context]\" block, when present, holds the current code (or only its changed regions) and the latest test run. Treat it as the source of truth.",
    "",
    `Entry function: ${entryName}`,
    `Language: ${label}`,
    "",
    `Challenge: ${challenge.title}`,
    "",
    challenge.statementMd.trim(),
  ].join("\n");
}

/**
 * The AI SDK takes the system prompt separately from the chat messages. A
 * system message marked `cache` carries Anthropic's ephemeral cache control;
 * OpenAI caches a long enough prefix automatically and ignores it.
 */
export function toStreamTextInput(messages: Array<ChatMessage & { cache?: boolean }>): {
  instructions: string | SystemModelMessage;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
} {
  const system = messages.filter((message) => message.role === "system");
  const chat: Array<{ role: "user" | "assistant"; content: string }> = [];
  for (const message of messages) {
    if (message.role !== "system") chat.push({ role: message.role, content: message.content });
  }
  const content = system.map((message) => message.content).join("\n\n");
  const cache = system.some((message) => message.cache === true);
  return {
    instructions: cache
      ? {
          role: "system",
          content,
          providerOptions: { anthropic: { cacheControl: { type: "ephemeral" } } },
        }
      : content,
    messages: chat,
  };
}
