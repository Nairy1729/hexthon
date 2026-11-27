"use client";

import { partForError, reportServiceFailure } from "@/lib/health/client";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import type { TurnDto } from "@/lib/session/queries";
import { toClosedReason } from "@/lib/stores/workspace";
import type { SentHint } from "./Composer";
import { useWorkspaceStoreApi } from "./workspace-store";

export const turnsKey = (sessionId: string) =>
  ["session", sessionId, "turns"] as const;
export const sessionKey = (sessionId: string) => ["session", sessionId] as const;

export type GenerateError =
  | { kind: "budget_exhausted"; used: number | null; budget: number | null }
  | { kind: "closed" }
  | { kind: "request"; message: string; prompt: string; provider?: boolean };

export type StreamingTurn = { prompt: string; text: string };

type ErrorBody = {
  error?: string;
  reason?: string;
  message?: string;
  used?: number;
  budget?: number;
};

async function readErrorBody(response: Response): Promise<ErrorBody> {
  try {
    const data: unknown = await response.json();
    if (typeof data === "object" && data !== null) return data as ErrorBody;
  } catch {
    // Not JSON; fall through.
  }
  return {};
}

export function useGenerate({
  sessionId,
  isAdmin,
  onTurnSaved,
}: {
  sessionId: string;
  /** Only the admin persona sends optimizer flags; the server ignores them otherwise. */
  isAdmin: boolean;
  /** Called after the new turn is saved and refetched, with the turn before it. */
  onTurnSaved: (turn: TurnDto, previous: TurnDto | null) => void;
}) {
  const queryClient = useQueryClient();
  const store = useWorkspaceStoreApi();
  const [streaming, setStreaming] = useState<StreamingTurn | null>(null);
  const [error, setError] = useState<GenerateError | null>(null);
  const busy = useRef(false);

  const send = useCallback(
    async (prompt: string, hints: SentHint[] = []): Promise<void> => {
      if (busy.current) return;
      busy.current = true;
      setError(null);
      setStreaming({ prompt, text: "" });
      const before = queryClient.getQueryData<TurnDto[]>(turnsKey(sessionId)) ?? [];

      const fail = (next: GenerateError) => {
        setStreaming(null);
        setError(next);
      };

      try {
        let response: Response;
        try {
          response = await fetch(`/api/sessions/${sessionId}/generate`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            // The current editor code is the context while debugging.
            body: JSON.stringify({
              prompt,
              code: store.getState().code,
              hints,
              ...(isAdmin ? { techniqueFlags: store.getState().techniqueFlags } : {}),
            }),
          });
        } catch {
          fail({
            kind: "request",
            prompt,
            message: "Could not reach the server. Check your connection and retry.",
          });
          return;
        }

        if (!response.ok) {
          const body = await readErrorBody(response);
          if (response.status === 503) reportServiceFailure(partForError(body.error));
          if (body.error === "rate_limited") {
            // A second send inside 2 seconds is dropped silently; the composer keeps the text.
            setStreaming(null);
            return;
          }
          if (body.error === "token_budget_exhausted") {
            fail({
              kind: "budget_exhausted",
              used: body.used ?? null,
              budget: body.budget ?? null,
            });
            await queryClient.invalidateQueries({ queryKey: sessionKey(sessionId) });
            return;
          }
          if (body.error === "session_closed") {
            // The shell swaps to the closed view; no generic error is shown.
            fail({ kind: "closed" });
            store.getState().markClosed(toClosedReason(body.reason));
            return;
          }
          fail({
            kind: "request",
            prompt,
            provider: body.error === "provider_not_configured",
            message:
              body.message ??
              `The request failed with status ${response.status}. Retry.`,
          });
          return;
        }

        if (!response.body) {
          fail({
            kind: "request",
            prompt,
            message: "The server returned an empty response. Retry.",
          });
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let text = "";
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            text += decoder.decode(value, { stream: true });
            setStreaming({ prompt, text });
          }
          text += decoder.decode();
        } catch {
          fail({
            kind: "request",
            prompt,
            provider: text.length === 0,
            message:
              text.length > 0
                ? `The response stopped after ${text.length} characters and was not saved. Retry.`
                : "The provider returned an error before any text. Check the API key and retry.",
          });
          return;
        }
        if (text.trim().length === 0) {
          fail({
            kind: "request",
            prompt,
            message: "The model returned no text. Retry.",
          });
          return;
        }

        await Promise.all([
          queryClient.invalidateQueries({ queryKey: turnsKey(sessionId) }),
          queryClient.invalidateQueries({ queryKey: sessionKey(sessionId) }),
        ]);
        const after = queryClient.getQueryData<TurnDto[]>(turnsKey(sessionId)) ?? [];
        const saved = after[after.length - 1];
        setStreaming(null);
        if (saved && after.length > before.length) {
          onTurnSaved(saved, before[before.length - 1] ?? null);
        }
      } finally {
        busy.current = false;
      }
    },
    [queryClient, sessionId, isAdmin, onTurnSaved, store],
  );

  return { send, streaming, error, clearError: () => setError(null) };
}
