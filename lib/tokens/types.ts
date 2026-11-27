import type {
  ContextBreakdown,
  ContextSummary,
  TechniqueFlags,
  TechniqueKey,
} from "@/lib/db/schema";
import type { ChatRole } from "./estimate";

export type { ContextBreakdown, ContextSummary, TechniqueFlags, TechniqueKey };

export const TECHNIQUE_KEYS: readonly TechniqueKey[] = [
  "stable_prefix",
  "code_elision",
  "rolling_summary",
  "diff_context",
];

export type CodeLang = "python" | "javascript";

export type Message = {
  role: ChatRole;
  content: string;
  /** Set on the system message when the provider should cache the prefix. */
  cache?: boolean;
};

export type ProviderName = "openai" | "anthropic" | "google" | "mock";

/** One finished PromptTurn with the facts the summary and diff need. */
export type TurnInput = {
  turnIndex: number;
  prompt: string;
  responseText: string;
  /** Tests passing after this turn's run, when a run was recorded for it. */
  passedCount?: number;
  totalCount?: number;
  /** Failing public test names from that run. Never hidden names. */
  failingPublic?: string[];
};

export type ChallengeInput = {
  title: string;
  statementMd: string;
  functionSignature: Record<CodeLang, string>;
};

/** The latest run, reduced to what a candidate may know. */
export type RunSummary = {
  passedCount: number;
  totalCount: number;
  publicFailing: string[];
  hiddenFailing: number;
};

/**
 * The request under construction. Each technique takes a draft and returns a
 * new one. The system prompt never changes after it is built.
 */
export type ContextDraft = {
  system: string;
  /** Rendered rolling summary, sent as its own message before the history. */
  summary?: string;
  /** Alternating user and assistant messages for the turns kept verbatim. */
  history: Message[];
  /** Rendered current-code section of the final context block. */
  codeBlock?: string;
  /** Rendered latest-run section of the final context block. */
  failingSummary?: string;
  userPrompt: string;
  /** Opening line of the final context block, such as "[Editor context]". */
  contextMarker: string;
  /** Extra line of the final context block, used while debugging. */
  contextLine?: string;
  notes: string[];
  /** Techniques that changed the request or marked it for caching. */
  techniques: string[];
  cacheSystem: boolean;
  /** Set by rolling_summary: the summary that stands in for older turns. */
  usedSummary?: ContextSummary;
};

/** Everything a technique may read besides the draft. */
export type TechniqueEnv = {
  flags: TechniqueFlags;
  provider: ProviderName;
  language: CodeLang;
  turns: TurnInput[];
  currentCode: string;
  /** The code last sent to the model, null before the first request. */
  lastCodeSent: string | null;
  /** The stored rolling summary, if any. */
  storedSummary: ContextSummary | null;
};

export type Technique = {
  key: TechniqueKey;
  apply: (draft: ContextDraft, env: TechniqueEnv) => ContextDraft;
};
