import { countTokens } from "@/lib/tokens/estimate";
import type { DebugFacts, Driver, Hint, Language } from "./driver";

export type SyntheticPersona = {
  key: string;
  name: string;
  email: string;
  challengeSlug: string;
  language: Language;
  /** Fixed, so the injected defect is the same on every run. */
  seed: number;
  /** How long ago the session started, in minutes. Between 2 hours and 2 days. */
  startedAgoMin: number;
  /** How long the sitting lasted, in minutes. */
  durationMin: number;
  /**
   * Replaces the challenge token budget for this session. Set only when the
   * persona is meant to reach a budget threshold with its few real turns.
   */
  tokenBudget?: number;
  /** The total this persona is written to land near. */
  targetTotal: number;
  /** The first prompt, used to print its heuristic breakdown before the session runs. */
  firstPrompt: string;
  play: (driver: Driver) => Promise<void>;
};

const HOUR = 60;

function firstWords(facts: DebugFacts, count: number): string {
  const words = facts.keywords.slice(0, count);
  return words.length > 0 ? words.join(" and ") : "changed";
}

function failing(facts: DebugFacts): string {
  const name = facts.failingPublic[0];
  return name ? `${name} is failing` : "some tests are failing";
}

/** Locates the defect: names the failing test and the area, asks for a minimal change. */
export function preciseDebugPrompt(entry: string, facts: DebugFacts): string {
  return (
    `\`${entry}\` regressed after my last change: ${failing(facts)}. ` +
    `The ${firstWords(facts, 2)} logic in my current code is the likely cause. ` +
    `Check only that part and restore the previous behaviour, leaving the rest as is. ` +
    `Keep the empty input, boundary and order handling unchanged.`
  );
}

/** Short, but still names the area. */
export function briefDebugPrompt(facts: DebugFacts): string {
  return `The ${firstWords(facts, 1)} part looks wrong, can you check it`;
}

const priyaPrompt =
  "Write `run_lru(capacity, ops)` in Python for an LRU cache. `ops` is a list of " +
  '`["put", key, value]` and `["get", key]`; return a list with one integer per get, ' +
  "-1 for a missing key. A put on an existing key must update the value and refresh " +
  "recency without evicting, and evict the least recently used key only when the size " +
  "exceeds capacity. Capacity 1 keeps only the newest key. Check basic_put_get: " +
  'capacity 2, [["put", 1, 1], ["put", 2, 2], ["get", 1], ["get", 2]] -> [1, 2]. ' +
  "Use OrderedDict, no classes.";

const marcusVague = "write a function that merges overlapping intervals";
function marcusRefined(failed: string[]): string {
  const list = failed.length > 0 ? failed.slice(0, 2).join(" and ") : "some tests";
  return (
    `mergeIntervals still fails ${list}: the touching example [[1, 3], [3, 5]] ` +
    "should return [[1, 5]] but comes back unmerged. Return the merged list sorted by " +
    "start in JavaScript, and keep basic_overlap and unsorted_input passing."
  );
}

const elenaFirst =
  "Write `aggregate_logs(lines)` in Python. `lines` is a list of access-log strings " +
  "`TIMESTAMP METHOD path status latencyMs`; return a dict keyed by the status code as " +
  'text, each value `{"count": n, "avgLatencyMs": mean rounded to 1 decimal}`. Skip ' +
  "malformed lines (missing fields, a non-numeric status, latency without `ms`) and " +
  "return {} for empty input. Check basic_two_codes: 200 at 100ms and 200ms, 500 at " +
  '50ms -> {"200": {"count": 2, "avgLatencyMs": 150}, "500": {"count": 1, "avgLatencyMs": 50}}.';
const elenaSecond =
  "Same function, please also check that 0ms counts as a valid latency, that a query " +
  "string such as /api/users?active=true does not change the grouping, and that the " +
  "rounding of 10, 10 and 11 -> 10.3 holds. single_line and empty_input must keep " +
  "passing. Return the complete function.";

const danielPasted =
  "Simulate a least-recently-used cache. You are given a capacity and a list of `get` " +
  "and `put` operations. Return the result of every `get`, in order.";

/** Daniel gives up on the model and types his own version, which never refreshes recency. */
const danielOwnCode = `function runLru(capacity, ops) {
  const cache = new Map();
  const out = [];
  for (const op of ops) {
    if (op[0] === "get") {
      out.push(cache.has(op[1]) ? cache.get(op[1]) : -1);
    } else {
      if (cache.size >= capacity && !cache.has(op[1])) {
        cache.delete(cache.keys().next().value);
      }
      cache.set(op[1], op[2]);
    }
  }
  return out;
}
`;

const sofiaFirst =
  "Implement merge_intervals(intervals) in Python: sort by start, merge overlapping and " +
  "touching intervals, return the merged list. Handle empty input and nested intervals, " +
  "for example unsorted_input [[8, 10], [1, 3]] -> [[1, 3], [8, 10]].";
const sofiaFixes = [
  "fix it",
  "still broken, please fix it",
  "fix the bug",
  "try again and fix it",
];

function repeatHints(prompt: string, index: number): Hint[] {
  const waste = countTokens(prompt);
  const hints: Hint[] = [
    { code: "statement_repeat", severity: "warn", estimatedWaste: waste, accepted: false },
  ];
  if (index > 0) {
    hints.push({ code: "near_duplicate", severity: "warn", estimatedWaste: waste, accepted: false });
  }
  return hints;
}

export const SYNTHETIC_PERSONAS: SyntheticPersona[] = [
  {
    key: "priya",
    name: "Priya Natarajan",
    email: "priya.natarajan@synthetic.verdict",
    challengeSlug: "lru-cache",
    language: "python",
    seed: 4101,
    startedAgoMin: 30 * HOUR,
    durationMin: 14,
    targetTotal: 90,
    firstPrompt: priyaPrompt,
    async play(d) {
      await d.prompt(priyaPrompt);
      await d.run();
      await d.inject();
      const facts = await d.debugFacts();
      await d.prompt(preciseDebugPrompt(d.entryName, facts));
      await d.run();
      await d.submit();
    },
  },
  {
    key: "marcus",
    name: "Marcus Chen",
    email: "marcus.chen@synthetic.verdict",
    challengeSlug: "merge-intervals",
    language: "javascript",
    seed: 4102,
    startedAgoMin: 5 * HOUR,
    durationMin: 17,
    targetTotal: 78,
    firstPrompt: marcusVague,
    async play(d) {
      await d.prompt(marcusVague);
      await d.run();
      await d.prompt(marcusRefined(d.failedLabels()));
      await d.run();
      await d.inject();
      await d.prompt("fix it");
      const facts = await d.debugFacts();
      await d.prompt(briefDebugPrompt(facts));
      await d.run();
      await d.submit();
    },
  },
  {
    key: "elena",
    name: "Elena Petrova",
    email: "elena.petrova@synthetic.verdict",
    challengeSlug: "log-status-aggregation",
    language: "python",
    seed: 4103,
    startedAgoMin: 44 * HOUR,
    durationMin: 15,
    targetTotal: 80,
    firstPrompt: elenaFirst,
    async play(d) {
      await d.prompt(elenaFirst);
      await d.run();
      await d.prompt(elenaSecond);
      await d.run();
      await d.submit();
    },
  },
  {
    key: "daniel",
    name: "Daniel Okafor",
    email: "daniel.okafor@synthetic.verdict",
    challengeSlug: "lru-cache",
    language: "javascript",
    seed: 4104,
    startedAgoMin: 2.5 * HOUR,
    durationMin: 11,
    tokenBudget: 4400,
    targetTotal: 20,
    firstPrompt: danielPasted,
    async play(d) {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        await d.tabAway();
        await d.tabAway();
        await d.paste(danielPasted.length);
        await d.prompt(danielPasted, { hints: repeatHints(danielPasted, attempt) });
        await d.run();
        await d.checkBudget();
      }
      await d.editCode(danielOwnCode);
      await d.run();
      await d.submit();
    },
  },
  {
    key: "sofia",
    name: "Sofia Rossi",
    email: "sofia.rossi@synthetic.verdict",
    challengeSlug: "merge-intervals",
    language: "python",
    seed: 4105,
    startedAgoMin: 19 * HOUR,
    durationMin: 19,
    targetTotal: 55,
    firstPrompt: sofiaFirst,
    async play(d) {
      await d.prompt(sofiaFirst);
      await d.run();
      await d.inject();
      for (const text of sofiaFixes) {
        await d.prompt(text);
        await d.run();
      }
      await d.letDeadlinePass();
    },
  },
];

/**
 * Not one of the five. The screenshot script drives it to the debugging phase
 * and deletes it afterwards, so the dashboard keeps showing five sessions.
 */
export const SHOTS_PERSONA: SyntheticPersona = {
  key: "shots",
  name: "Screenshot Candidate",
  email: "shots@synthetic.verdict",
  challengeSlug: "lru-cache",
  language: "python",
  seed: 4199,
  startedAgoMin: 0,
  durationMin: 0,
  targetTotal: 0,
  firstPrompt: priyaPrompt,
  async play(d) {
    await d.prompt(priyaPrompt);
    await d.run();
    await d.inject();
    await d.prompt("fix it");
    await d.run();
  },
};