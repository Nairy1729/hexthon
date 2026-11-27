import { createStore } from "zustand/vanilla";
import type { CandidateRunDto } from "@/lib/execution/sanitize";
import { ALL_TECHNIQUES_ON } from "@/lib/tokens/flags";
import type { TechniqueFlags, TechniqueKey } from "@/lib/tokens/types";

export type SaveState = "saved" | "saving" | "unsaved";

/** Why the session closed under the candidate. */
export type ClosedReason = "submitted" | "time_expired";

/** Maps the `reason` of a 409 `session_closed` response. */
export function toClosedReason(reason: unknown): ClosedReason {
  return reason === "time_expired" ? "time_expired" : "submitted";
}

export type WorkspaceInit = {
  code: string;
  tokensUsed: number;
  /** Admin-only optimizer defaults; others keep all on and never send them. */
  techniqueFlags?: TechniqueFlags;
};

/** A failed run request, shown inline in the results panel. */
export type RunError =
  | { kind: "executor_unavailable"; hint: string; message: string }
  | { kind: "closed" }
  | { kind: "too_large"; maxBytes: number }
  | { kind: "timeout"; message: string }
  | { kind: "request"; message: string };

export type WorkspaceState = {
  code: string;
  /** The last code the server confirmed saving. */
  savedCode: string;
  isDirty: boolean;
  saveState: SaveState;
  lastSavedAt: number | null;
  tokensUsed: number;
  /** The code most recently applied from the assistant, if any. */
  lastAppliedCode: string | null;
  /** Turn whose code was not auto-applied because of manual edits. */
  declinedTurnIndex: number | null;
  /** Previous runs, newest first. Hydrated from GET /runs. */
  runs: CandidateRunDto[];
  /** The run shown in the results panel. Null shows the empty state. */
  selectedRunId: string | null;
  isRunning: boolean;
  runError: RunError | null;
  /** Set when the server reports the session closed; the shell shows the closed view. */
  closedReason: ClosedReason | null;
  /** Saves any pending edit and resolves when done. Registered by `useAutosave`. */
  autosaveFlush: (() => Promise<void>) | null;
  setCode: (code: string) => void;
  applyAssistantCode: (code: string) => void;
  /**
   * The defect was injected: the mutated code replaces the editor content
   * without the dirty check (the server already holds it), and the baseline
   * run becomes the one shown.
   */
  applyInjection: (code: string, baselineRun: CandidateRunDto) => void;
  declineAutoApply: (turnIndex: number) => void;
  markSaving: () => void;
  markSaved: (savedCode: string, at: number) => void;
  markSaveFailed: () => void;
  setTokensUsed: (tokensUsed: number) => void;
  hydrateRuns: (runs: CandidateRunDto[]) => void;
  beginRun: () => boolean;
  finishRun: (run: CandidateRunDto | null, error?: RunError | null) => void;
  selectRun: (runId: string) => void;
  dismissRunError: () => void;
  markClosed: (reason: ClosedReason) => void;
  setAutosaveFlush: (flush: (() => Promise<void>) | null) => void;
  /** Admin Optimizer toggles, sent with each generate request. */
  techniqueFlags: TechniqueFlags;
  setTechniqueFlag: (key: TechniqueKey, enabled: boolean) => void;
};

/**
 * An assistant reply replaces the editor automatically only when the editor is
 * empty or still holds the last code the assistant put there. The previous
 * turn's snapshot covers a reload, where the in-memory last-applied is lost.
 */
export function canAutoApply(
  code: string,
  lastAppliedCode: string | null,
  previousSnapshot: string | null,
): boolean {
  if (code.trim() === "") return true;
  if (lastAppliedCode !== null && code === lastAppliedCode) return true;
  if (previousSnapshot !== null && code === previousSnapshot) return true;
  return false;
}

export function createWorkspaceStore(init: WorkspaceInit) {
  return createStore<WorkspaceState>()((set) => ({
    code: init.code,
    savedCode: init.code,
    isDirty: false,
    saveState: "saved",
    lastSavedAt: null,
    tokensUsed: init.tokensUsed,
    lastAppliedCode: null,
    declinedTurnIndex: null,
    runs: [],
    selectedRunId: null,
    isRunning: false,
    runError: null,
    closedReason: null,
    autosaveFlush: null,
    techniqueFlags: init.techniqueFlags ?? { ...ALL_TECHNIQUES_ON },
    setTechniqueFlag: (key, enabled) =>
      set((state) => ({ techniqueFlags: { ...state.techniqueFlags, [key]: enabled } })),
    setCode: (code) =>
      set((state) => {
        const isDirty = code !== state.savedCode;
        return {
          code,
          isDirty,
          saveState: !isDirty
            ? "saved"
            : state.saveState === "saving"
              ? "saving"
              : "unsaved",
        };
      }),
    applyAssistantCode: (code) =>
      set((state) => {
        const isDirty = code !== state.savedCode;
        return {
          code,
          lastAppliedCode: code,
          declinedTurnIndex: null,
          isDirty,
          saveState: !isDirty ? "saved" : "unsaved",
        };
      }),
    applyInjection: (code, baselineRun) =>
      set((state) => ({
        code,
        savedCode: code,
        isDirty: false,
        saveState: "saved",
        lastSavedAt: Date.now(),
        lastAppliedCode: code,
        declinedTurnIndex: null,
        runs: [baselineRun, ...state.runs.filter((run) => run.id !== baselineRun.id)],
        selectedRunId: baselineRun.id,
        runError: null,
      })),
    declineAutoApply: (turnIndex) => set({ declinedTurnIndex: turnIndex }),
    markSaving: () => set({ saveState: "saving" }),
    markSaved: (savedCode, at) =>
      set((state) => {
        const isDirty = state.code !== savedCode;
        return {
          savedCode,
          isDirty,
          saveState: isDirty ? "unsaved" : "saved",
          lastSavedAt: at,
        };
      }),
    markSaveFailed: () => set({ saveState: "unsaved" }),
    setTokensUsed: (tokensUsed) => set({ tokensUsed }),
    hydrateRuns: (runs) =>
      set((state) => {
        // A run finished in this tab before hydration landed stays on top.
        const known = new Set(state.runs.map((run) => run.id));
        const merged = [...state.runs, ...runs.filter((run) => !known.has(run.id))];
        return {
          runs: merged,
          selectedRunId: state.selectedRunId ?? merged[0]?.id ?? null,
        };
      }),
    beginRun: () => {
      let started = false;
      set((state) => {
        if (state.isRunning) return state;
        started = true;
        return { isRunning: true, runError: null };
      });
      return started;
    },
    finishRun: (run, error = null) =>
      set((state) => {
        if (!run) return { isRunning: false, runError: error };
        return {
          isRunning: false,
          runError: null,
          runs: [run, ...state.runs.filter((item) => item.id !== run.id)],
          selectedRunId: run.id,
        };
      }),
    selectRun: (runId) => set({ selectedRunId: runId, runError: null }),
    dismissRunError: () => set({ runError: null }),
    markClosed: (reason) =>
      set((state) => (state.closedReason ? state : { closedReason: reason })),
    setAutosaveFlush: (autosaveFlush) => set({ autosaveFlush }),
  }));
}

export type WorkspaceStore = ReturnType<typeof createWorkspaceStore>;
