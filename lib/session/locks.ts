import type { Phase } from "./engine";

/**
 * Anti-cheat for the debugging phase. While a defect is injected, anything the
 * candidate produced before the injection stays visible as a row, but its code
 * is withheld. Enforced on the server: the history and turns payloads simply
 * do not contain the code.
 */
export type LockReason = "pre_injection";

export type LockState = {
  phase: Phase;
  /**
   * When the defect was injected: the baseline run's creation time. All rows
   * written by the injection transaction share it, so `createdAt < cutoff`
   * excludes only entries from before.
   */
  cutoff: Date | null;
};

export const LOCKED_PHASES: readonly Phase[] = ["bug_injected", "debugging"];

export function isLockPhase(phase: Phase): boolean {
  return LOCKED_PHASES.includes(phase);
}

export function lockReasonFor(createdAt: Date, state: LockState | null): LockReason | null {
  if (!state || !isLockPhase(state.phase) || !state.cutoff) return null;
  return createdAt.getTime() < state.cutoff.getTime() ? "pre_injection" : null;
}

export const LOCKED_TOOLTIP = "Locked during the debugging phase";
export const LOCKED_CODE_NOTE = "Code hidden during debugging";

export class LockedRevisionError extends Error {
  constructor() {
    super("This revision is locked during the debugging phase.");
    this.name = "LockedRevisionError";
  }
}
