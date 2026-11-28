/**
 * Clarify questions, hand-written. Entities come only from the challenge's function name,
 * parameter names, return-shape keys and public test names, never from statement prose and
 * never from a hidden test. Pure: the gate derives the context and passes it in.
 */
export type ClarifyPhase = "generating" | "debugging";

export type ClarifyContext = {
  slug?: string;
  phase: ClarifyPhase;
  /** The function name in the candidate's language. */
  functionName: string;
  parameterNames: string[];
  /** Keys of the returned object, from the Output section's object literal. */
  returnKeys: string[];
  /** Public tests that failed on the latest run. Hidden test names never reach this. */
  publicFailingTestNames: string[];
};

type ChallengeQuestions = {
  /** Input format. */
  input: (fn: string) => string;
  /** Output shape. */
  output: (fn: string) => string;
  /** One edge-case category. */
  edge: (fn: string) => string;
};

/** Three questions per published challenge, keyed by slug. */
export const CHALLENGE_QUESTIONS: Readonly<Record<string, ChallengeQuestions>> = {
  "lru-cache": {
    input: (fn) => `When \`${fn}\` is called, what do \`capacity\` and \`ops\` contain?`,
    output: (fn) => `What should \`${fn}\` return, and which operations add an entry to the result?`,
    edge: () => "What should happen when a put arrives while the cache is already full?",
  },
  "log-status-aggregation": {
    input: () => "What does one element of `lines` look like, and which fields does it have?",
    output: (fn) => `What should \`${fn}\` return for each status code, including \`count\` and \`avgLatencyMs\`?`,
    edge: () => "What should happen to a line that is malformed?",
  },
  "merge-intervals": {
    input: () => "What does each element of `intervals` look like, and can the list be unsorted or empty?",
    output: (fn) => `What should \`${fn}\` return, and how should the result be ordered?`,
    edge: () => "What should happen when two intervals only touch at an endpoint?",
  },
};

function code(name: string): string {
  return `\`${name}\``;
}

/** "`a`", "`a` and `b`", "`a`, `b` and `c`". */
export function joinCode(names: readonly string[]): string {
  const quoted = names.map(code);
  if (quoted.length <= 1) return quoted[0] ?? "";
  return `${quoted.slice(0, -1).join(", ")} and ${quoted[quoted.length - 1]}`;
}

function genericQuestions(context: ClarifyContext): ChallengeQuestions {
  const params = context.parameterNames.slice(0, 3);
  const keys = context.returnKeys.slice(0, 3);
  return {
    input: () =>
      params.length > 0 ? `What is the shape of ${joinCode(params)} on the way in?` : "What is the input format?",
    output: (fn) => {
      const subject = fn === "" ? "the function" : code(fn);
      return keys.length > 0
        ? `What should ${subject} return, including ${joinCode(keys)}?`
        : `What should ${subject} return?`;
    },
    edge: () => "What should happen for an empty input?",
  };
}

function debuggingQuestions(context: ClarifyContext): string[] {
  const failing = context.publicFailingTestNames.slice(0, 2);
  const first =
    failing.length === 0
      ? "Which results changed since your last run, and what did your code return for them?"
      : `Which behaviour ${failing.length === 1 ? "does" : "do"} ${joinCode(failing)} expect, and what does your code return instead?`;
  const subject = context.functionName === "" ? "the function" : code(context.functionName);
  return [first, `Which part of ${subject} do you suspect, and what input shows the wrong output?`];
}

/**
 * Generating: input format, output shape and one edge case. Debugging: the failing public
 * test names (or the changed results) and the suspected function.
 */
export function buildClarifyQuestions(context: ClarifyContext): string[] {
  if (context.phase === "debugging") return debuggingQuestions(context);
  const set = (context.slug ? CHALLENGE_QUESTIONS[context.slug] : undefined) ?? genericQuestions(context);
  return [set.input(context.functionName), set.output(context.functionName), set.edge(context.functionName)];
}
