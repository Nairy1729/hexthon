"use client";

import { useEffect } from "react";
import { saveCode } from "@/app/actions/session";
import { toClosedReason } from "@/lib/stores/workspace";
import { useWorkspaceStoreApi } from "./workspace-store";

const DEBOUNCE_MS = 1500;
const RETRY_MS = 5000;

/**
 * Debounces editor changes by 1.5s, then saves through the `saveCode` Server
 * Action. The server records an `autosave` IntegrityEvent at most once per 30s.
 *
 * Saves run one after another. The store also gets a `flush` that saves any
 * pending edit and resolves once it is done, which submit awaits first. A save
 * refused because the session closed switches the workspace to the closed view.
 */
export function useAutosave(sessionId: string, enabled: boolean) {
  const store = useWorkspaceStoreApi();

  useEffect(() => {
    if (!enabled) return;
    let timer: number | undefined;
    let stopped = false;
    let chain: Promise<void> = Promise.resolve();

    const schedule = (delay: number) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void flush(), delay);
    };

    const saveOnce = async () => {
      if (stopped) return;
      const state = store.getState();
      if (!state.isDirty || state.closedReason) return;
      const code = state.code;
      state.markSaving();
      // "rejected": the server refused (closed session); never retried.
      // "network": the request failed; retried after a pause.
      let outcome: "saved" | "rejected" | "network" = "saved";
      try {
        const result = await saveCode(sessionId, code);
        if (result.ok) {
          store.getState().markSaved(code, Date.now());
        } else {
          store.getState().markSaveFailed();
          outcome = "rejected";
          if (result.error === "session_closed") {
            store.getState().markClosed(toClosedReason(result.reason));
          }
        }
      } catch {
        store.getState().markSaveFailed();
        outcome = "network";
      }
      if (stopped) return;
      if (outcome === "network") schedule(RETRY_MS);
      else if (outcome === "saved" && store.getState().isDirty) {
        // Typed again while the save was in flight.
        schedule(DEBOUNCE_MS);
      }
    };

    const flush = (): Promise<void> => {
      window.clearTimeout(timer);
      chain = chain.then(saveOnce).catch(() => undefined);
      return chain;
    };

    store.getState().setAutosaveFlush(flush);

    const unsubscribe = store.subscribe((state, previous) => {
      if (state.code !== previous.code && state.isDirty) schedule(DEBOUNCE_MS);
    });

    const onVisibility = () => {
      if (document.visibilityState === "hidden") void flush();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      stopped = true;
      window.clearTimeout(timer);
      unsubscribe();
      store.getState().setAutosaveFlush(null);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [sessionId, enabled, store]);
}
