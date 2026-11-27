import type { Phase } from "@/lib/session/engine";
import type { ScoringInput } from "@/lib/scoring/types";

/**
 * Session replay, built only from stored data: prompts, runs, phase-change and
 * integrity events, and the token ledger. Nothing here is recorded for the
 * replay; the scrubber just reconstructs the workspace at a moment in time.
 */
export type ReplayResultRow = { name: string; visibility: "public" | "hidden"; passed: boolean };

export type ReplayPrompt = {
  kind: "prompt";
  id: string;
  tMs: number;
  turnIndex: number;
  prompt: string;
  response: string;
  /** Tokens this turn billed to the candidate (prompt plus completion). */
  tokens: number;
  /** The code in the assistant's reply, or null when it had none. */
  code: string | null;
  /** Gate mode stored on the turn. Null on turns stored before the gate. */
  assistantMode: "clarify" | "partial" | "full" | null;
};

export type ReplayRun = {
  kind: "run";
  id: string;
  tMs: number;
  runNumber: number;
  isBaseline: boolean;
  passed: number;
  total: number;
  results: ReplayResultRow[];
  code: string;
};

export type ReplayPhase = { kind: "phase"; id: string; tMs: number; phase: Phase };

/** A tick on the track: tab_blur, paste or budget_warning. */
export type ReplayIntegrity = {
  kind: "integrity";
  id: string;
  tMs: number;
  type: "tab_blur" | "paste" | "budget_warning";
  label: string;
};

export type ReplayEvent = ReplayPrompt | ReplayRun | ReplayPhase | ReplayIntegrity;

export type ReplayData = {
  sessionId: string;
  candidateName: string;
  challengeTitle: string;
  language: "python" | "javascript";
  tokenBudget: number;
  /** Length of the track: start to submit or expiry. */
  durationMs: number;
  /** When the defect was introduced, or null for a session that never got one. */
  injectionMs: number | null;
  events: ReplayEvent[];
};

const PHASE_EVENTS: Record<string, Phase> = {
  session_start: "generating",
  tests_passed: "tests_passing",
  bug_injected: "bug_injected",
  debug_started: "debugging",
  submit: "submitted",
  time_expired: "expired",
};

const TICK_TYPES = new Set(["tab_blur", "paste", "budget_warning"]);

/** Within one timestamp: prompt, then run, then the phase change it caused, then ticks. */
const RANK: Record<ReplayEvent["kind"], number> = { prompt: 0, run: 1, phase: 2, integrity: 3 };

function tickLabel(type: string, metadata: Record<string, unknown>): string {
  if (type === "tab_blur") return "Left the tab";
  if (type === "paste") {
    const chars = Number(metadata.chars ?? metadata.length ?? 0);
    return chars > 0 ? `Pasted ${chars.toLocaleString("en-US")} characters` : "Pasted text";
  }
  const threshold = Number(metadata.threshold ?? 0);
  return threshold > 0 ? `Token budget ${threshold}% used` : "Token budget warning";
}

export function buildReplay(input: ScoringInput): ReplayData {
  const startMs = input.session.startedAt?.getTime() ?? input.turns[0]?.createdAt.getTime() ?? 0;
  const at = (date: Date) => Math.max(0, date.getTime() - startMs);

  // Billable ledger rows by turn; a turn without one falls back to its own token fields.
  const billed = new Map<string, number>();
  for (const row of input.ledger) {
    if (row.billableToCandidate && row.promptTurnId) {
      billed.set(row.promptTurnId, (billed.get(row.promptTurnId) ?? 0) + row.actualTokens);
    }
  }

  const events: ReplayEvent[] = [];
  for (const turn of input.turns) {
    events.push({
      kind: "prompt",
      id: `prompt:${turn.id}`,
      tMs: at(turn.createdAt),
      turnIndex: turn.turnIndex,
      prompt: turn.prompt,
      response: turn.responseText,
      tokens: billed.get(turn.id) ?? turn.promptTokens + turn.completionTokens,
      code: null,
      assistantMode: turn.assistantMode ?? null,
    });
  }
  for (const run of input.runs) {
    events.push({
      kind: "run",
      id: `run:${run.id}`,
      tMs: at(run.createdAt),
      runNumber: run.runNumber,
      isBaseline: run.isInjectionBaseline,
      passed: run.passedCount,
      total: run.totalCount,
      results: run.results.map((result) => ({
        name: result.name,
        visibility: result.visibility,
        passed: result.passed,
      })),
      code: run.code,
    });
  }
  let injectionMs: number | null = null;
  for (const event of input.integrityEvents) {
    const phase = PHASE_EVENTS[event.type];
    if (phase) {
      events.push({ kind: "phase", id: `phase:${event.id}`, tMs: at(event.createdAt), phase });
      if (event.type === "bug_injected") injectionMs = at(event.createdAt);
    } else if (TICK_TYPES.has(event.type)) {
      events.push({
        kind: "integrity",
        id: `tick:${event.id}`,
        tMs: at(event.createdAt),
        type: event.type as ReplayIntegrity["type"],
        label: tickLabel(event.type, event.metadata),
      });
    }
  }
  events.sort((a, b) => a.tMs - b.tMs || RANK[a.kind] - RANK[b.kind]);

  const lastMs = events.length > 0 ? (events[events.length - 1]?.tMs ?? 0) : 0;
  return {
    sessionId: input.session.id,
    candidateName: input.session.candidateName,
    challengeTitle: input.challenge.title,
    language: input.session.language,
    tokenBudget: input.session.tokenBudget,
    durationMs: Math.max(lastMs, input.session.timeUsedSec * 1000, 1000),
    injectionMs,
    events,
  };
}

export type ReplayFrame = {
  phase: Phase;
  /** The editor: the latest code the candidate's prompts or runs carried. */
  code: string;
  transcript: ReplayPrompt[];
  lastRun: ReplayRun | null;
  tokensUsed: number;
  /** Index of the latest event at or before the time, or -1. */
  eventIndex: number;
};

/** The workspace as it stood at `tMs`. Pure and linear in the event count. */
export function frameAt(data: ReplayData, tMs: number): ReplayFrame {
  let phase: Phase = "not_started";
  let code = "";
  let lastRun: ReplayRun | null = null;
  let tokensUsed = 0;
  let eventIndex = -1;
  const transcript: ReplayPrompt[] = [];
  data.events.forEach((event, index) => {
    if (event.tMs > tMs) return;
    eventIndex = index;
    if (event.kind === "phase") phase = event.phase;
    else if (event.kind === "run") {
      lastRun = event;
      code = event.code;
    } else if (event.kind === "prompt") {
      transcript.push(event);
      tokensUsed += event.tokens;
      const reply = extractCode(event.response);
      if (reply !== null) code = reply;
    }
  });
  return { phase, code, transcript, lastRun, tokensUsed, eventIndex };
}

/** The first fenced code block in an assistant reply, or null. */
export function extractCode(response: string): string | null {
  const match = /```[a-zA-Z]*\r?\n([\s\S]*?)```/.exec(response);
  return match?.[1]?.replace(/\s+$/, "") ?? null;
}

/** The time of the next (dir 1) or previous (dir -1) event. Stays put at either end. */
export function stepTime(data: ReplayData, tMs: number, dir: 1 | -1): number {
  const times = [...new Set(data.events.map((event) => event.tMs))].sort((a, b) => a - b);
  if (dir === 1) return times.find((time) => time > tMs) ?? Math.max(tMs, data.durationMs);
  for (let i = times.length - 1; i >= 0; i -= 1) {
    const time = times[i];
    if (time !== undefined && time < tMs) return time;
  }
  return 0;
}

export const REPLAY_SPEEDS = [1, 4, 16] as const;
export type ReplaySpeed = (typeof REPLAY_SPEEDS)[number];

/** "12:34" for under an hour, "1:02:03" past it. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}
