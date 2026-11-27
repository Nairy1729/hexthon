/**
 * The 14 s session replay on the landing page as a pure function of time.
 * `frameAt(t, shape)` returns everything the trace draws at second `t`, so the
 * client island only owns a clock. Mirrors the real flow: prompt, generate, run,
 * defect, debug prompt, fix, score.
 */
export const DURATION_S = 14;
/** The settled last frame: shown as the static view under reduced motion. */
export const FINAL_T = 13;
export const TYPING_CPS = 28;
/** How much of each prompt is typed; the full text stays in trace.json. */
export const PROMPT_CHARS = [84, 64] as const;

export type TracePhase = "generating" | "tests_passing" | "bug_injected" | "debugging" | "submitted";
export type RowState = "idle" | "pass" | "fail";
export type DefectState = "none" | "broken" | "fixed";

export type TimelineShape = {
  testCount: number;
  /** Indexes into the test list of the tests the baseline run failed. */
  failing: number[];
  /** Billed tokens after each turn, cumulative. */
  tokensAfterTurn: [number, number];
  componentCount: number;
  codeLines: number;
  /** Characters actually typed for each prompt (after excerpting). */
  promptChars: [number, number];
};

export type Frame = {
  t: number;
  phase: TracePhase;
  typed: [number, number];
  skeleton: boolean;
  codeLines: number;
  rows: RowState[];
  tokens: number;
  diff: boolean;
  defect: DefectState;
  banner: boolean;
  /** 0 to 1 */
  ring: number;
  /** 0 to 1 for each component */
  bars: number[];
  evidence: boolean;
  /** Card opacity: dips at the end of the loop and returns in the first 0.3 s. */
  opacity: number;
};

const T = {
  p1: 0.3,
  response: 3.4,
  codeStart: 3.8,
  codeStep: 0.16,
  run: 5.1,
  rowStep: 0.12,
  defect: 6.8,
  diffEnd: 7.9,
  breakRows: 7.1,
  banner: 7.2,
  debugStart: 7.9,
  fix: 10.5,
  fixRows: 10.7,
  bannerEnd: 11.3,
  score: 11.3,
  scoreDur: 1.0,
  evidence: 12.5,
  fadeOut: 13.4,
};

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const ramp = (t: number, from: number, to: number) => clamp01((t - from) / (to - from));

export function typedChars(t: number, start: number, total: number): number {
  return Math.min(total, Math.max(0, Math.floor((t - start) * TYPING_CPS)));
}

/** Seconds a prompt of `chars` characters takes to type. */
export function typingSeconds(chars: number): number {
  return chars / TYPING_CPS;
}

export function frameAt(t: number, shape: TimelineShape): Frame {
  const { testCount, failing } = shape;
  const p2Start = T.debugStart + 0.1;
  const typed: [number, number] = [typedChars(t, T.p1, shape.promptChars[0]), typedChars(t, p2Start, shape.promptChars[1])];

  const rows: RowState[] = Array.from({ length: testCount }, (_, i) => {
    let state: RowState = "idle";
    if (t >= T.run + i * T.rowStep) state = "pass";
    const k = failing.indexOf(i);
    if (k >= 0 && t >= T.breakRows + k * T.rowStep) state = "fail";
    if (k >= 0 && t >= T.fixRows + k * T.rowStep) state = "pass";
    return state;
  });

  const tokens =
    t < T.run
      ? 0
      : t < T.fix
        ? Math.round(shape.tokensAfterTurn[0] * ramp(t, T.run, T.run + 1))
        : Math.round(shape.tokensAfterTurn[0] + (shape.tokensAfterTurn[1] - shape.tokensAfterTurn[0]) * ramp(t, T.fix, T.fix + 0.8));

  let phase: TracePhase = "generating";
  if (t >= T.run + testCount * T.rowStep) phase = "tests_passing";
  if (t >= T.defect) phase = "bug_injected";
  if (t >= T.debugStart) phase = "debugging";
  if (t >= T.score) phase = "submitted";

  const opacity = t >= T.fadeOut ? 1 - ramp(t, T.fadeOut, DURATION_S) : ramp(t, 0, 0.3);

  return {
    t,
    phase,
    typed,
    skeleton: t >= T.response && t < T.codeStart,
    codeLines: t < T.codeStart ? 0 : Math.min(shape.codeLines, Math.floor((t - T.codeStart) / T.codeStep) + 1),
    rows,
    tokens,
    diff: t >= T.defect && t < T.diffEnd,
    defect: t >= T.fix ? "fixed" : t >= T.defect ? "broken" : "none",
    banner: t >= T.banner && t < T.bannerEnd,
    ring: ramp(t, T.score, T.score + T.scoreDur),
    bars: Array.from({ length: shape.componentCount }, (_, i) => ramp(t, T.score + 0.15 + i * 0.12, T.score + 0.15 + i * 0.12 + 0.8)),
    evidence: t >= T.evidence,
    opacity,
  };
}

/** "00:07.4" style timecode for the corner of the card. */
export function timecode(t: number): string {
  const whole = Math.floor(t);
  const tenth = Math.floor((t - whole) * 10);
  return `00:${String(whole).padStart(2, "0")}.${tenth}`;
}
