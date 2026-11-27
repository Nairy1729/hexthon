import type { Phase } from "@/lib/session/engine";

export const PHASE_VALUES = [
  "not_started",
  "generating",
  "tests_passing",
  "bug_injected",
  "debugging",
  "submitted",
  "expired",
] as const satisfies readonly Phase[];

export const SCORED_VALUES = ["scored", "unscored"] as const;

export type EvaluatorFilters = {
  /** Challenge id. */
  challenge?: string;
  language?: "python" | "javascript";
  phase?: (typeof PHASE_VALUES)[number];
  scored?: (typeof SCORED_VALUES)[number];
  /** First day, inclusive, as YYYY-MM-DD (UTC). */
  from?: string;
  /** Last day, inclusive, as YYYY-MM-DD (UTC). */
  to?: string;
  /** Matches the candidate name or email. */
  q?: string;
};

type Params =
  | URLSearchParams
  | Record<string, string | string[] | undefined>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function read(params: Params, key: string): string | undefined {
  if (params instanceof URLSearchParams) return params.get(key) ?? undefined;
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
}

function validDay(value: string | undefined): string | undefined {
  if (!value || !DAY.test(value)) return undefined;
  return Number.isNaN(Date.parse(`${value}T00:00:00Z`)) ? undefined : value;
}

/** Reads the dashboard filters from a query string. Unknown or malformed values are dropped. */
export function parseFilters(params: Params): EvaluatorFilters {
  const filters: EvaluatorFilters = {};
  const challenge = read(params, "challenge");
  if (challenge && UUID.test(challenge)) filters.challenge = challenge;
  const language = read(params, "language");
  if (language === "python" || language === "javascript") filters.language = language;
  const phase = read(params, "phase");
  if (phase && (PHASE_VALUES as readonly string[]).includes(phase)) {
    filters.phase = phase as EvaluatorFilters["phase"];
  }
  const scored = read(params, "scored");
  if (scored === "scored" || scored === "unscored") filters.scored = scored;
  const from = validDay(read(params, "from"));
  if (from) filters.from = from;
  const to = validDay(read(params, "to"));
  if (to) filters.to = to;
  const q = read(params, "q")?.trim().slice(0, 80);
  if (q) filters.q = q;
  return filters;
}

/** The inverse of `parseFilters`: only set filters appear, in a stable order. */
export function filtersToSearchParams(filters: EvaluatorFilters): URLSearchParams {
  const out = new URLSearchParams();
  for (const key of ["challenge", "language", "phase", "scored", "from", "to", "q"] as const) {
    const value = filters[key];
    if (value) out.set(key, value);
  }
  return out;
}

export function activeFilterCount(filters: EvaluatorFilters): number {
  return Object.values(filters).filter(Boolean).length;
}

/** Start and end instants of the date range, or null when unbounded. */
export function dateRange(filters: EvaluatorFilters): { from: Date | null; to: Date | null } {
  return {
    from: filters.from ? new Date(`${filters.from}T00:00:00.000Z`) : null,
    to: filters.to ? new Date(`${filters.to}T23:59:59.999Z`) : null,
  };
}
