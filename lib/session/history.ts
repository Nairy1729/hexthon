import { diffLines } from "diff";
import type { Phase } from "./engine";
import { lockReasonFor, type LockReason, type LockState } from "./locks";

type RunStatus = "queued" | "running" | "completed" | "failed" | "timed_out";

type Base = {
  id: string;
  /** ISO timestamp. */
  at: string;
  /** Seconds since the session started, never negative. */
  offsetSec: number;
};

type Lockable = {
  /** True when the code is withheld because the entry predates the injected defect. */
  locked: boolean;
  lockReason: LockReason | null;
};

export type PromptHistoryEntry = Base & Lockable & {
  kind: "prompt";
  turnIndex: number;
  /** First 120 characters of the prompt. */
  preview: string;
  tokens: number;
  /** The code the assistant returned, or null when it returned none. */
  code: string | null;
  /** Gate mode recorded on the turn. Null for rows from before the gate. */
  assistantMode: "clarify" | "partial" | "full" | null;
};

export type RunHistoryEntry = Base & Lockable & {
  kind: "run";
  runNumber: number;
  /** The run recorded when the defect was injected. */
  isBaseline: boolean;
  status: RunStatus;
  passedCount: number;
  totalCount: number;
  durationMs: number;
  /** The exact code that was run, or null for runs stored before code was kept. */
  code: string | null;
};

export type PhaseHistoryEntry = Base & {
  kind: "phase";
  phase: Phase;
};

export type HistoryEntry = PromptHistoryEntry | RunHistoryEntry | PhaseHistoryEntry;

export type CodeHistoryEntry =
  | (PromptHistoryEntry & { code: string })
  | (RunHistoryEntry & { code: string });

export function hasCode(entry: HistoryEntry): entry is CodeHistoryEntry {
  return (
    entry.kind !== "phase" && !entry.locked && entry.code !== null && entry.code !== ""
  );
}

export type RunTone = "pass" | "partial" | "fail";

/** Emerald when every test passed, amber when some did, red otherwise. */
export function runTone(
  run: Pick<RunHistoryEntry, "status" | "passedCount" | "totalCount">,
): RunTone {
  if (run.status !== "completed" || run.totalCount === 0) return "fail";
  if (run.passedCount === run.totalCount) return "pass";
  return run.passedCount > 0 ? "partial" : "fail";
}

const PREVIEW_CHARS = 120;

export function promptPreview(prompt: string): string {
  const flat = prompt.replace(/\s+/g, " ").trim();
  return flat.length > PREVIEW_CHARS ? `${flat.slice(0, PREVIEW_CHARS)}…` : flat;
}

/** Integrity event types that mark a phase change, and the phase they mean. */
const PHASE_EVENTS: Partial<Record<string, Phase>> = {
  session_start: "generating",
  tests_passed: "tests_passing",
  bug_injected: "bug_injected",
  debug_started: "debugging",
  submit: "submitted",
  time_expired: "expired",
};

export type HistorySource = {
  startedAt: Date | null;
  turns: Array<{
    id: string;
    turnIndex: number;
    prompt: string;
    codeSnapshot: string;
    promptTokens: number;
    completionTokens: number;
    createdAt: Date;
    assistantMode?: "clarify" | "partial" | "full" | null;
  }>;
  /** Oldest first, so `runNumber` can be assigned. */
  runs: Array<{
    id: string;
    status: RunStatus;
    passedCount: number;
    totalCount: number;
    durationMs: number;
    code: string;
    isInjectionBaseline?: boolean;
    createdAt: Date;
  }>;
  events: Array<{ id: string; type: string; createdAt: Date }>;
  /** Present while a defect is injected; withholds code from earlier entries. */
  lock?: LockState | null;
};

/** On equal timestamps a phase change follows the prompt or run that caused it. */
const KIND_RANK = { prompt: 0, run: 1, phase: 2 } as const;

/**
 * Merges prompts, finished runs, and phase changes into one list, newest
 * first. It carries counts and the candidate's own code only: no test names,
 * inputs, or expected values.
 */
export function buildHistory(source: HistorySource): HistoryEntry[] {
  const entries: HistoryEntry[] = [];
  const startMs = source.startedAt?.getTime() ?? null;
  const base = (id: string, at: Date): Base => ({
    id,
    at: at.toISOString(),
    offsetSec:
      startMs === null ? 0 : Math.max(0, Math.floor((at.getTime() - startMs) / 1000)),
  });

  const lockOf = (createdAt: Date, code: string): Lockable & { code: string | null } => {
    const lockReason = lockReasonFor(createdAt, source.lock ?? null);
    if (lockReason) return { locked: true, lockReason, code: null };
    return { locked: false, lockReason: null, code: code === "" ? null : code };
  };

  for (const turn of source.turns) {
    entries.push({
      ...base(`prompt:${turn.id}`, turn.createdAt),
      kind: "prompt",
      turnIndex: turn.turnIndex,
      preview: promptPreview(turn.prompt),
      tokens: turn.promptTokens + turn.completionTokens,
      assistantMode: turn.assistantMode ?? null,
      ...lockOf(turn.createdAt, turn.codeSnapshot),
    });
  }

  source.runs.forEach((run, index) => {
    if (run.status === "queued" || run.status === "running") return;
    entries.push({
      ...base(`run:${run.id}`, run.createdAt),
      kind: "run",
      runNumber: index + 1,
      status: run.status,
      passedCount: run.passedCount,
      totalCount: run.totalCount,
      durationMs: run.durationMs,
      isBaseline: run.isInjectionBaseline ?? false,
      ...lockOf(run.createdAt, run.code),
    });
  });

  for (const event of source.events) {
    const phase = PHASE_EVENTS[event.type];
    if (!phase) continue;
    entries.push({ ...base(`phase:${event.id}`, event.createdAt), kind: "phase", phase });
  }

  return entries
    .map((entry, order) => ({ entry, order }))
    .sort(
      (a, b) =>
        new Date(a.entry.at).getTime() - new Date(b.entry.at).getTime() ||
        KIND_RANK[a.entry.kind] - KIND_RANK[b.entry.kind] ||
        a.order - b.order,
    )
    .map(({ entry }) => entry)
    .reverse();
}

export type LineChanges = { added: number; removed: number };

/** Lines added and removed going from `original` to `modified`. */
export function countLineChanges(original: string, modified: string): LineChanges {
  let added = 0;
  let removed = 0;
  for (const part of diffLines(original, modified)) {
    const lines = part.count ?? 0;
    if (part.added) added += lines;
    else if (part.removed) removed += lines;
  }
  return { added, removed };
}
