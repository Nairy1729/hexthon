"use client";

import { useCallback, useEffect, useRef } from "react";
import { recordIntegrityEvent } from "@/app/actions/session";

const PASTE_WINDOW_MS = 5000;

/**
 * Records `tab_blur` / `tab_focus` on visibility changes and `paste` events
 * from the editor. Pastes are limited to one event per 5s: the first goes out
 * immediately and later ones in the window are summed into one trailing event.
 */
export function useIntegrityEvents(sessionId: string, enabled: boolean) {
  const lastPasteAt = useRef(0);
  const pendingChars = useRef(0);
  const pasteTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!enabled) return;
    const onVisibility = () => {
      const type =
        document.visibilityState === "hidden" ? "tab_blur" : "tab_focus";
      void recordIntegrityEvent({ sessionId, type }).catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [sessionId, enabled]);

  useEffect(() => {
    return () => window.clearTimeout(pasteTimer.current);
  }, []);

  return useCallback(
    (chars: number) => {
      if (!enabled || chars <= 0) return;
      const send = (count: number) => {
        lastPasteAt.current = Date.now();
        void recordIntegrityEvent({
          sessionId,
          type: "paste",
          metadata: { chars: count },
        }).catch(() => {});
      };
      const elapsed = Date.now() - lastPasteAt.current;
      if (elapsed >= PASTE_WINDOW_MS) {
        send(chars);
        return;
      }
      pendingChars.current += chars;
      if (pasteTimer.current === undefined) {
        pasteTimer.current = window.setTimeout(() => {
          const total = pendingChars.current;
          pendingChars.current = 0;
          pasteTimer.current = undefined;
          if (total > 0) send(total);
        }, PASTE_WINDOW_MS - elapsed);
      }
    },
    [sessionId, enabled],
  );
}
