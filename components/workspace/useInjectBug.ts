"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { injectBug } from "@/app/actions/session";
import { sound } from "@/lib/audio/sound";
import { redactCodeBlocks } from "@/lib/ai/extract";
import type { SessionStateDto, TurnDto } from "@/lib/session/queries";
import { toClosedReason } from "@/lib/stores/workspace";
import { historyKey } from "./HistoryDrawer";
import { sessionKey, turnsKey } from "./useGenerate";
import { runsKey } from "./useRunTests";
import { useWorkspaceStoreApi } from "./workspace-store";

export type InjectError = { message: string };

/**
 * Calls the `injectBug` Server Action. On success the mutated code replaces
 * the editor (without the dirty check; the server already holds it), the
 * baseline run is selected, and the phase moves to `bug_injected`.
 */
export function useInjectBug(sessionId: string) {
  const store = useWorkspaceStoreApi();
  const queryClient = useQueryClient();
  const [injecting, setInjecting] = useState(false);
  const [error, setError] = useState<InjectError | null>(null);

  const inject = useCallback(async () => {
    if (injecting) return;
    setInjecting(true);
    setError(null);
    try {
      // A save in flight must not land after the mutated code replaces the editor.
      await store.getState().autosaveFlush?.();
      const result = await injectBug(sessionId);
      if (result.ok) {
        sound.bugInjected();
        store.getState().applyInjection(result.code, result.baselineRun);
        // Hide earlier code at once; the refetch below brings the server's version.
        queryClient.setQueryData<TurnDto[]>(turnsKey(sessionId), (turns) =>
          turns?.map((turn) => ({
            ...turn,
            locked: true,
            lockReason: "pre_injection" as const,
            codeHidden: turn.codeSnapshot !== "",
            codeSnapshot: "",
            responseText: redactCodeBlocks(turn.responseText, ""),
          })),
        );
        queryClient.setQueryData<SessionStateDto>(sessionKey(sessionId), (old) =>
          old ? { ...old, phase: result.phase } : old,
        );
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: sessionKey(sessionId) }),
          queryClient.invalidateQueries({ queryKey: turnsKey(sessionId) }),
          queryClient.invalidateQueries({ queryKey: historyKey(sessionId) }),
        ]);
        void queryClient.invalidateQueries({ queryKey: runsKey(sessionId) });
        return;
      }
      switch (result.error) {
        case "session_closed":
          store.getState().markClosed(toClosedReason(result.reason));
          return;
        case "run_in_progress":
          setError({ message: "A test run is in progress. Wait for it to finish, then retry." });
          return;
        case "wrong_phase":
          // Another tab got there first; show the real phase.
          await queryClient.invalidateQueries({ queryKey: sessionKey(sessionId) });
          setError({ message: "The session is no longer in the tests-passing phase." });
          return;
        case "run_timeout":
          setError({ message: "Injecting the defect took longer than 45 seconds. Retry." });
          return;
        case "executor_unavailable":
          setError({ message: `${result.message} Set EXECUTOR=local or start Piston.` });
          return;
        case "injection_failed":
          setError({ message: result.message });
          return;
        case "session_not_found":
        case "invalid_request":
          setError({ message: "This session no longer exists." });
          return;
      }
    } catch {
      setError({ message: "Could not reach the server. Your code is unchanged; retry." });
    } finally {
      setInjecting(false);
    }
  }, [injecting, queryClient, sessionId, store]);

  return { inject, injecting, error, clearError: () => setError(null) };
}
