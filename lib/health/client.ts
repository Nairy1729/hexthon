import type { HealthPart } from "./executor";

export const SERVICE_FAILURE_EVENT = "verdict:service-failure";

/** A mutation answered 503: tell the nav pill to turn red now, without waiting for its next poll. */
export function reportServiceFailure(part: HealthPart): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<HealthPart>(SERVICE_FAILURE_EVENT, { detail: part }));
}

/** Maps a 503 error code from a mutation to the part that failed. */
export function partForError(code: string | undefined): HealthPart {
  if (code === "provider_not_configured") return "ai";
  if (code === "executor_unavailable") return "executor";
  return "database";
}
