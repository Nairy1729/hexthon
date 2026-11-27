import type { CodeLanguage } from "./extract";
import type { AssistantMode } from "./gate";
import { buildSystemPrompt, getEntrySignature, type PromptChallenge } from "./prompts";

const LANGUAGE_LABEL: Record<CodeLanguage, string> = {
  python: "Python",
  javascript: "JavaScript",
};

/**
 * Three system prompts, one per gate mode. Each is byte-identical for a given
 * challenge, language, and mode: no timestamps, ids, or per-turn facts.
 * `full` is the historical prompt, unchanged.
 */
export function buildSystemPromptForMode(
  challenge: PromptChallenge,
  language: CodeLanguage,
  mode: AssistantMode,
): string {
  if (mode === "full") return buildSystemPrompt(challenge, language);
  const entryName = challenge.functionSignature[language];
  const signature = getEntrySignature(challenge.statementMd, language, entryName);
  const label = LANGUAGE_LABEL[language];
  const contract =
    mode === "clarify"
      ? [
          "Output contract:",
          "- Do not write code. Do not open a code fence.",
          "- Ask 2 or 3 short questions about the input format, the output shape, and one edge case.",
          "- Do not name hidden tests.",
        ]
      : [
          "Output contract:",
          "- Do not write a complete implementation.",
          `- Respond with the signature \`${signature}\`, a docstring, and TODO comments, or only the sub-part the candidate named.`,
          "- No main guard, no prints, no extra files, no tests.",
        ];
  return [
    `You are a senior ${label} engineer helping a candidate implement one function for a timed coding challenge.`,
    "",
    ...contract,
    "",
    `Entry function: ${entryName}`,
    `Language: ${label}`,
    "",
    `Challenge: ${challenge.title}`,
    "",
    challenge.statementMd.trim(),
  ].join("\n");
}
