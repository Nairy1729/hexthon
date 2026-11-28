import type {
  LanguageModelV4,
  LanguageModelV4CallOptions,
  LanguageModelV4Prompt,
  LanguageModelV4StreamPart,
  LanguageModelV4Usage,
} from "@ai-sdk/provider";
import { parseContextBlock } from "@/lib/tokens/context/format";
import { countMessages, countTokens, type ChatMessage } from "@/lib/tokens/estimate";
import type { CodeLanguage } from "./extract";
import {
  classifyPrompt as classifyPromptMode,
  renderClarifyReply,
  type AssistantMode,
  type GateChallenge,
} from "./gate";

export const MOCK_PROVIDER = "mock";
export const MOCK_MODEL_ID = "verdict-mock";
export const MOCK_CHUNK_SIZE = 24;
export const MOCK_CHUNK_DELAY_MS = 15;

const SPECIFIC_MIN_LENGTH = 120;
const SPECIFIC_MIN_KEYWORDS = 2;
export const SPECIFIC_KEYWORDS = [
  "edge",
  "empty",
  "round",
  "skip",
  "malformed",
  "evict",
  "recency",
  "touching",
  "sort",
  "return",
  "example",
  "test",
] as const;
const FIX_WORDS = ["fix", "failing", "bug"] as const;

export type MockFixture = {
  language: CodeLanguage;
  /** The reference solution, which passes every test. */
  cleanCode: string;
  /** The reference with the first non-generic bug template applied, if any. */
  buggyCode: string | null;
  /**
   * Set while a defect is injected. Server-side only: the keywords and the
   * candidate's own pre-injection code never reach a client except through a
   * response the mock chooses to give.
   */
  debug?: MockDebug;
  /**
   * The editor code, set by the server. Context may carry only a diff of it,
   * so the mock reads the code here when it checks whether a prompt quotes it.
   */
  currentCode?: string;
  /**
   * When set, the reply is routed by the specificity gate. Absent, the mock
   * keeps its previous vague/specific behaviour so older callers stay stable.
   */
  gate?: GateChallenge;
  /** Phase passed to the gate. Defaults to generating. */
  gatePhase?: string;
  /** Skips a second classification when the server already chose a mode. */
  assistantMode?: AssistantMode;
};

export type MockDebug = {
  /** The candidate's own passing code from before the injection. */
  preInjectionCode: string;
  /** Words naming the area of the injected defect. */
  localizationKeywords: string[];
};

export type PromptKind = "vague" | "specific";

export function classifyPrompt(prompt: string): PromptKind {
  if (prompt.length < SPECIFIC_MIN_LENGTH) return "vague";
  const lower = prompt.toLowerCase();
  const hits = SPECIFIC_KEYWORDS.filter((word) => lower.includes(word));
  return hits.length >= SPECIFIC_MIN_KEYWORDS ? "specific" : "vague";
}

export function wantsFix(prompt: string): boolean {
  const lower = prompt.toLowerCase();
  return FIX_WORDS.some((word) => lower.includes(word));
}

export type MockChoice = {
  kind: PromptKind | "fix";
  code: string;
  buggy: boolean;
};

export function chooseMockCode(prompt: string, fixture: MockFixture): MockChoice {
  if (wantsFix(prompt)) {
    return { kind: "fix", code: fixture.cleanCode, buggy: false };
  }
  if (classifyPrompt(prompt) === "specific" || fixture.buggyCode === null) {
    return { kind: "specific", code: fixture.cleanCode, buggy: false };
  }
  return { kind: "vague", code: fixture.buggyCode, buggy: true };
}

const EXPLANATIONS: Record<MockChoice["kind"], string> = {
  vague:
    "I implemented the function from your description and covered the main case. Run the tests tab examples against it and tell me what should change.",
  specific:
    "I followed the behaviour you described, including the edge cases you listed. The function below returns the documented result for each of them.",
  fix: "I reviewed the failing behaviour and corrected the logic. The complete function is below.",
};

/** Keyword hit on a word start, so `get` does not match `forget`. Symbols match anywhere. */
export function mentionsKeyword(text: string, keyword: string): boolean {
  const lower = text.toLowerCase();
  const word = keyword.toLowerCase();
  if (!/^[a-z0-9_]+$/.test(word)) return lower.includes(word);
  return new RegExp(`(^|[^a-z0-9_])${word}`).test(lower);
}

const DEBUG_PROMPT_MIN_LENGTH = 80;
const DEBUG_QUOTE_MIN_LENGTH = 8;
const DEBUG_FIX_WORDS = ["fix", "bug", "failing"] as const;
export const DEBUG_QUESTION =
  "Which tests fail? Share the failing test names or the function you suspect.";

export type DebugReply =
  | { kind: "localized"; code: string }
  | { kind: "question" };

/**
 * Debugging replies: a prompt that names the area of the defect, or that asks
 * for a fix and points at a failing public test or a line of the current code
 * (80 characters or more), gets the candidate's own fixed code. Anything else
 * gets a question and no code.
 */
export function chooseDebugReply(lastUserMessage: string, fixture: MockFixture): DebugReply {
  const debug = fixture.debug;
  if (!debug) return { kind: "question" };
  const parts = parseContextBlock(lastUserMessage);
  const prompt = parts.prompt;
  const lower = prompt.toLowerCase();

  const namesArea = debug.localizationKeywords.some((word) => mentionsKeyword(prompt, word));
  const asksForFix = DEBUG_FIX_WORDS.some((word) => lower.includes(word));
  const namesFailingTest = parts.failingPublic.some(
    (name) => name.length > 0 && lower.includes(name.toLowerCase()),
  );
  const quotesCode = (fixture.currentCode ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .some((line) => line.length >= DEBUG_QUOTE_MIN_LENGTH && prompt.includes(line));
  const pointsAtFailure =
    asksForFix &&
    (namesFailingTest || quotesCode) &&
    prompt.length >= DEBUG_PROMPT_MIN_LENGTH;

  return namesArea || pointsAtFailure
    ? { kind: "localized", code: debug.preInjectionCode }
    : { kind: "question" };
}

function localizationSentence(keywords: string[]): string {
  const words = keywords.filter((word) => /^[A-Za-z0-9_]+$/.test(word)).slice(0, 2);
  const area = words.length > 0 ? words.map((word) => `\`${word}\``).join(" and ") : "the changed line";
  return `The failing tests point at the code that handles ${area}.`;
}

export function buildMockDebugResponseText(
  lastUserMessage: string,
  fixture: MockFixture,
): string {
  const reply = chooseDebugReply(lastUserMessage, fixture);
  if (reply.kind === "question") return DEBUG_QUESTION;
  const explanation = `${localizationSentence(fixture.debug?.localizationKeywords ?? [])} I restored the original behaviour with a minimal change, and the complete function is below.`;
  return `${explanation}\n\n\`\`\`${fixture.language}\n${reply.code.trimEnd()}\n\`\`\`\n`;
}

const GENERIC_CLARIFY = [
  "What is the input format?",
  "What should the function return?",
  "What should happen for an empty input?",
].join("\n");

function resolveMode(prompt: string, fixture: MockFixture): AssistantMode | null {
  if (fixture.assistantMode) return fixture.assistantMode;
  if (!fixture.gate) return null;
  return classifyPromptMode(
    parseContextBlock(prompt).prompt,
    fixture.gate,
    fixture.gatePhase ?? "generating",
  ).mode;
}

function entryLine(code: string, language: CodeLanguage): string {
  const pattern =
    language === "python"
      ? /^def\s+\w+\s*\([^)]*\)\s*(?:->\s*[^:\n]+)?:/m
      : /^(?:async\s+)?function\s+\w+\s*\([^)]*\)/m;
  return code.match(pattern)?.[0] ?? (language === "python" ? "def solve():" : "function solve()");
}

/** Signature, docstring, and TODOs. The body returns an empty value, so it cannot pass a suite. */
export function buildPartialCode(prompt: string, fixture: MockFixture): string {
  const signature = entryLine(fixture.cleanCode, fixture.language);
  const named = prompt.match(/`([A-Za-z_][A-Za-z0-9_]*)`/)?.[1];
  const todo = named ? `TODO: implement \`${named}\` only` : "TODO: implement the named case only";
  const returnsObject = signature.includes("dict") || prompt.includes("{}");
  const empty = returnsObject ? "{}" : "[]";
  if (fixture.language === "python") {
    return `${signature}\n    """${todo}."""\n    # ${todo}\n    return ${empty}\n`;
  }
  return `${signature} {\n  /**\n   * ${todo}.\n   */\n  // ${todo}\n  return ${empty};\n}\n`;
}

function partialResponse(prompt: string, fixture: MockFixture): string {
  const code = buildPartialCode(parseContextBlock(prompt).prompt, fixture);
  return `The signature and the open parts are below.\n\n\`\`\`${fixture.language}\n${code.trimEnd()}\n\`\`\`\n`;
}

export function buildMockResponseText(
  prompt: string,
  fixture: MockFixture,
): string {
  const mode = resolveMode(prompt, fixture);
  if (mode === "clarify") {
    return fixture.gate ? renderClarifyReply(fixture.gate) : GENERIC_CLARIFY;
  }
  if (mode === "partial") return partialResponse(prompt, fixture);
  if (fixture.debug) return buildMockDebugResponseText(prompt, fixture);
  // The final message may close with a context block; only the candidate's own words count.
  const choice = chooseMockCode(parseContextBlock(prompt).prompt, fixture);
  return `${EXPLANATIONS[choice.kind]}\n\n\`\`\`${fixture.language}\n${choice.code.trimEnd()}\n\`\`\`\n`;
}

export function chunkText(text: string, size: number): string[] {
  const chunks: string[] = [];
  for (let index = 0; index < text.length; index += size) {
    chunks.push(text.slice(index, index + size));
  }
  return chunks;
}

function promptToMessages(prompt: LanguageModelV4Prompt): ChatMessage[] {
  const messages: ChatMessage[] = [];
  for (const message of prompt) {
    if (message.role === "system") {
      messages.push({ role: "system", content: message.content });
      continue;
    }
    if (message.role !== "user" && message.role !== "assistant") continue;
    const text = message.content
      .map((part) => (part.type === "text" ? part.text : ""))
      .join("");
    messages.push({ role: message.role, content: text });
  }
  return messages;
}

function lastUserText(messages: ChatMessage[]): string {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message && message.role === "user") return message.content;
  }
  return "";
}

/**
 * The mock simulates prefix caching so its savings are genuine: when the
 * system message carries the cache marker and an earlier turn exists, the
 * whole system prompt counts as a cache read. Turn 0 never hits.
 */
export function simulateCachedTokens(prompt: LanguageModelV4Prompt): number {
  const system = prompt.find((message) => message.role === "system");
  if (!system || system.role !== "system") return 0;
  const marked = system.providerOptions?.anthropic?.cacheControl !== undefined;
  const hasEarlierTurn = prompt.some((message) => message.role === "assistant");
  return marked && hasEarlierTurn ? countTokens(system.content) : 0;
}

function buildUsage(
  promptTokens: number,
  completionTokens: number,
  cachedTokens: number,
): LanguageModelV4Usage {
  return {
    inputTokens: {
      total: promptTokens,
      noCache: promptTokens - cachedTokens,
      cacheRead: cachedTokens > 0 ? cachedTokens : undefined,
      cacheWrite: undefined,
    },
    outputTokens: {
      total: completionTokens,
      text: completionTokens,
      reasoning: undefined,
    },
  };
}
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * A LanguageModelV4 that replays the session's reference solution. It makes no
 * network calls, so MOCK_AI=true gives a deterministic offline demo loop.
 */
export function createMockModel(
  fixture: MockFixture,
  options: { chunkDelayMs?: number } = {},
): LanguageModelV4 {
  const chunkDelayMs = options.chunkDelayMs ?? MOCK_CHUNK_DELAY_MS;

  function respond(callOptions: LanguageModelV4CallOptions) {
    const messages = promptToMessages(callOptions.prompt);
    const text = buildMockResponseText(lastUserText(messages), fixture);
    // Counts the exact messages the request builder produced.
    const usage = buildUsage(
      countMessages(messages),
      countTokens(text),
      simulateCachedTokens(callOptions.prompt),
    );
    return { text, usage };
  }

  return {
    specificationVersion: "v4",
    provider: MOCK_PROVIDER,
    modelId: MOCK_MODEL_ID,
    supportedUrls: {},

    async doGenerate(callOptions) {
      const { text, usage } = respond(callOptions);
      return {
        content: [{ type: "text", text }],
        finishReason: { unified: "stop", raw: "stop" },
        usage,
        warnings: [],
      };
    },

    async doStream(callOptions) {
      const { text, usage } = respond(callOptions);
      const chunks = chunkText(text, MOCK_CHUNK_SIZE);
      const textId = "text-0";
      let step = -2;

      const stream = new ReadableStream<LanguageModelV4StreamPart>({
        async pull(controller) {
          if (callOptions.abortSignal?.aborted) {
            controller.close();
            return;
          }
          if (step === -2) {
            controller.enqueue({ type: "stream-start", warnings: [] });
            controller.enqueue({ type: "text-start", id: textId });
            step = -1;
            return;
          }
          step += 1;
          const chunk = chunks[step];
          if (chunk !== undefined) {
            await delay(chunkDelayMs);
            controller.enqueue({ type: "text-delta", id: textId, delta: chunk });
            return;
          }
          controller.enqueue({ type: "text-end", id: textId });
          controller.enqueue({
            type: "finish",
            usage,
            finishReason: { unified: "stop", raw: "stop" },
          });
          controller.close();
        },
      });

      return { stream };
    },
  };
}
