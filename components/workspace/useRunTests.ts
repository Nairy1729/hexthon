"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect } from "react";
import { partForError, reportServiceFailure } from "@/lib/health/client";
import type { CandidateRunDto } from "@/lib/execution/sanitize";
import type { SessionStateDto } from "@/lib/session/queries";
import { toClosedReason, type RunError } from "@/lib/stores/workspace";
import { sound } from "@/lib/audio/sound";
import { sessionKey } from "./useGenerate";
import { useWorkspaceStoreApi } from "./workspace-store";

export const runsKey = (sessionId: string) => ["session", sessionId, "runs"] as const;

type ErrorBody = {
  error?: string;
  reason?: string;
  message?: string;
  hint?: string;
  maxBytes?: number;
};

async function readErrorBody(response: Response): Promise<ErrorBody> {
  try {
    return (await response.json()) as ErrorBody;
  } catch {
    return {};
  }
}

async function fetchRuns(sessionId: string): Promise<CandidateRunDto[]> {
  const response = await fetch(`/api/sessions/${sessionId}/runs`);
  if (!response.ok) {
    throw new Error(`Loading runs failed with status ${response.status}.`);
  }
  const data = (await response.json()) as { runs: CandidateRunDto[] };
  return data.runs;
}

/** Loads previous runs once into the workspace store. */
export function useHydrateRuns(sessionId: string) {
  const store = useWorkspaceStoreApi();
  const query = useQuery({
    queryKey: runsKey(sessionId),
    queryFn: () => fetchRuns(sessionId),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  const data = query.data;
  useEffect(() => {
    if (data) store.getState().hydrateRuns(data);
  }, [data, store]);
  return query;
}

/**
 * Returns `runTests`, which posts the editor contents to the run endpoint.
 * A second trigger while a run is in flight is ignored, and a 409
 * `run_in_progress` from the server is ignored silently.
 */
export function useRunTests(sessionId: string, enabled: boolean) {
  const store = useWorkspaceStoreApi();
  const queryClient = useQueryClient();

  return useCallback(async () => {
    if (!enabled) return;
    if (!store.getState().beginRun()) return;
    sound.runStart();
    const code = store.getState().code;

    const fail = (error: RunError) => store.getState().finishRun(null, error);

    try {
      let response: Response;
      try {
        response = await fetch(`/api/sessions/${sessionId}/run`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ code }),
        });
      } catch {
        fail({
          kind: "request",
          message: "Could not reach the server. Check your connection and retry.",
        });
        return;
      }

      if (!response.ok) {
        const body = await readErrorBody(response);
        if (response.status === 503) reportServiceFailure(partForError(body.error));
        if (body.error === "rate_limited") {
          // One run per 2 seconds: an accidental double press is dropped without a message.
          store.getState().finishRun(null);
          return;
        }
        if (body.error === "run_in_progress") {
          store.getState().finishRun(null);
          return;
        }
        if (body.error === "executor_unavailable") {
          fail({
            kind: "executor_unavailable",
            hint: body.hint ?? "Set EXECUTOR=local or start Piston",
            message: body.message ?? "The code executor is not reachable.",
          });
          return;
        }
        if (body.error === "session_closed") {
          // The shell swaps to the closed view; no generic error is shown.
          fail({ kind: "closed" });
          store.getState().markClosed(toClosedReason(body.reason));
          return;
        }
        if (body.error === "code_too_large") {
          fail({ kind: "too_large", maxBytes: body.maxBytes ?? 51200 });
          return;
        }
        if (body.error === "run_timeout") {
          fail({
            kind: "timeout",
            message: body.message ?? "The run exceeded 45 seconds and was stopped.",
          });
          return;
        }
        fail({
          kind: "request",
          message:
            body.message ?? `The run failed with status ${response.status}. Retry.`,
        });
        return;
      }

      const data = (await response.json()) as {
        run: CandidateRunDto;
        phase?: SessionStateDto["phase"];
        debug?: SessionStateDto["debug"];
      };
      store.getState().finishRun(data.run);
      const { phase } = data;
      if (phase) {
        // The first green moves the phase to tests_passing; show it at once.
        queryClient.setQueryData<SessionStateDto>(sessionKey(sessionId), (old) =>
          old ? { ...old, phase, debug: data.debug ?? old.debug } : old,
        );
      }
      void queryClient.invalidateQueries({ queryKey: sessionKey(sessionId) });
    } catch {
      fail({ kind: "request", message: "The run response could not be read. Retry." });
    }
  }, [enabled, queryClient, sessionId, store]);
}

/**
 * Ctrl/Cmd+Enter anywhere in the page runs the tests, except inside the prompt
 * composer (where it sends the prompt) and Monaco (which has its own command).
 */
export function useRunShortcut(run: () => void) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey)) return;
      const target = event.target;
      if (
        target instanceof Element &&
        (target.closest("[data-composer]") || target.closest(".monaco-editor"))
      ) {
        return;
      }
      event.preventDefault();
      run();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [run]);
}
