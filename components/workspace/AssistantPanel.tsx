"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertCircle, Loader2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { switchSessionToMock } from "@/app/actions/provider";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatInt } from "@/lib/session/display";
import type { TurnDto } from "@/lib/session/queries";
import { canAutoApply } from "@/lib/stores/workspace";
import {
  AssistantMessage,
  CandidateMessage,
} from "./AssistantMessage";
import { Composer, type HintContext } from "./Composer";
import { TokenMeter } from "./TokenMeter";
import { turnsKey, useGenerate } from "./useGenerate";
import { useWorkspaceStore, useWorkspaceStoreApi } from "./workspace-store";

async function fetchTurns(sessionId: string): Promise<TurnDto[]> {
  const response = await fetch(`/api/sessions/${sessionId}/turns`);
  if (!response.ok) {
    throw new Error(`Loading turns failed with status ${response.status}.`);
  }
  const data = (await response.json()) as { turns: TurnDto[] };
  return data.turns;
}

/** Admin only: finish this session on the offline mock and resend the failed prompt. */
function SwitchToMockButton({
  sessionId,
  onSwitched,
}: {
  sessionId: string;
  onSwitched: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [failure, setFailure] = useState<string | null>(null);
  return (
    <>
      <Button
        type="button"
        size="xs"
        variant="outline"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setFailure(null);
            const result = await switchSessionToMock(sessionId);
            if (result.ok) onSwitched();
            else setFailure(`Switch failed: ${result.error}.`);
          })
        }
      >
        {pending ? <Loader2 className="animate-spin" /> : null}
        Switch this session to Mock AI
      </Button>
      {failure ? <span className="text-xs text-destructive">{failure}</span> : null}
    </>
  );
}

export function AssistantPanel({
  sessionId,
  language,
  tokenBudget,
  statementMd,
  phase,
  isAdmin,
}: {
  sessionId: string;
  language: "python" | "javascript";
  tokenBudget: number;
  statementMd: string;
  phase: string;
  /** The admin persona sees the Optimizer toggle and sends its flags. */
  isAdmin: boolean;
}) {
  const store = useWorkspaceStoreApi();
  const code = useWorkspaceStore((state) => state.code);
  const tokensUsed = useWorkspaceStore((state) => state.tokensUsed);
  const declinedTurnIndex = useWorkspaceStore((state) => state.declinedTurnIndex);
  const runs = useWorkspaceStore((state) => state.runs);

  const turnsQuery = useQuery({
    queryKey: turnsKey(sessionId),
    queryFn: () => fetchTurns(sessionId),
  });
  const turns = useMemo(() => turnsQuery.data ?? [], [turnsQuery.data]);

  const onTurnSaved = useCallback(
    (turn: TurnDto, previous: TurnDto | null) => {
      if (!turn.codeSnapshot) return;
      const state = store.getState();
      if (
        canAutoApply(
          state.code,
          state.lastAppliedCode,
          previous?.codeSnapshot ?? null,
        )
      ) {
        state.applyAssistantCode(turn.codeSnapshot);
      } else {
        state.declineAutoApply(turn.turnIndex);
      }
    },
    [store],
  );

  const { send, streaming, error, clearError } = useGenerate({
    sessionId,
    isAdmin,
    onTurnSaved,
  });

  // Context for the pre-send hints. Runs are newest first; the injection baseline is not a candidate run.
  const hintContext = useMemo<HintContext>(() => {
    const candidateRuns = runs.filter((run) => !run.isInjectionBaseline);
    const latest = candidateRuns[0] ?? null;
    return {
      statementMd,
      phase,
      priorPrompts: turns.map((turn) => {
        const run = candidateRuns.find((item) => item.turnIndex === turn.turnIndex);
        return {
          text: turn.prompt,
          ...(run ? { passed: run.passedCount, total: run.totalCount } : {}),
        };
      }),
      lastRunSummary: latest
        ? {
            publicFailing: latest.results.flatMap((result) =>
              result.visibility === "public" && !result.passed ? [result.name] : [],
            ),
            passedCount: latest.passedCount,
            totalCount: latest.totalCount,
          }
        : null,
    };
  }, [runs, turns, statementMd, phase]);

  const exhausted = tokensUsed >= tokenBudget;
  const busy = streaming !== null;

  const bottomRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [turns.length, streaming?.text.length, error]);

  const lastTurnIndex = turns.length > 0 ? turns[turns.length - 1]?.turnIndex : null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-border px-3">
        <h2 className="text-sm font-semibold">Assistant</h2>
        <span className="font-mono text-xs text-muted-foreground">
          {turns.length} {turns.length === 1 ? "turn" : "turns"}
        </span>
      </div>

      <div className="shrink-0">
        <TokenMeter sessionId={sessionId} isAdmin={isAdmin} />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {turnsQuery.isPending ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-8 w-2/3 self-end" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : turnsQuery.isError ? (
          <Alert variant="destructive">
            <AlertCircle />
            <AlertTitle>History did not load</AlertTitle>
            <AlertDescription>{turnsQuery.error.message}</AlertDescription>
            <AlertAction>
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => void turnsQuery.refetch()}
              >
                Retry
              </Button>
            </AlertAction>
          </Alert>
        ) : turns.length === 0 && !streaming ? (
          <p className="text-sm text-muted-foreground">
            Describe the function you need. Reference the tests tab for exact
            behaviour.
          </p>
        ) : (
          <div className="flex flex-col gap-4">
            {turns.map((turn) => {
              const isLast = turn.turnIndex === lastTurnIndex;
              const hasCode = turn.codeSnapshot.length > 0;
              return (
                <div key={turn.id} className="flex flex-col gap-3">
                  <CandidateMessage prompt={turn.prompt} />
                  <AssistantMessage
                    responseText={turn.responseText}
                    language={language}
                    streaming={false}
                    applied={hasCode && code === turn.codeSnapshot}
                    showManualEditsNote={
                      isLast &&
                      hasCode &&
                      declinedTurnIndex === turn.turnIndex &&
                      code !== turn.codeSnapshot
                    }
                    tokens={turn.promptTokens + turn.completionTokens}
                    codeHidden={turn.locked && turn.codeHidden}
                    mode={turn.assistantMode}
                    onApply={
                      hasCode && !turn.locked
                        ? () => store.getState().applyAssistantCode(turn.codeSnapshot)
                        : null
                    }
                  />
                </div>
              );
            })}
            {streaming ? (
              <div className="flex flex-col gap-3">
                <CandidateMessage prompt={streaming.prompt} />
                <AssistantMessage
                  responseText={streaming.text}
                  language={language}
                  streaming
                  applied={false}
                  showManualEditsNote={false}
                  tokens={null}
                  onApply={null}
                />
              </div>
            ) : null}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="shrink-0">
        {error ? (
          <div className="px-3 pb-2">
            {error.kind === "request" ? (
              <Alert variant="destructive">
                <AlertCircle />
                <AlertTitle>Request failed</AlertTitle>
                <AlertDescription>{error.message}</AlertDescription>
                <AlertAction>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => void send(error.prompt)}
                  >
                    Retry
                  </Button>
                  {isAdmin && error.provider ? (
                    <SwitchToMockButton
                      sessionId={sessionId}
                      onSwitched={() => void send(error.prompt)}
                    />
                  ) : null}
                </AlertAction>
              </Alert>
            ) : error.kind === "closed" ? (
              <Alert variant="destructive">
                <AlertCircle />
                <AlertDescription>
                  This session is closed. Prompts are no longer accepted.
                </AlertDescription>
              </Alert>
            ) : null}
          </div>
        ) : null}
        {exhausted || error?.kind === "budget_exhausted" ? (
          <div className="px-3 pb-2">
            <Alert variant="destructive">
              <AlertCircle />
              <AlertDescription>
                Token budget exhausted ({formatInt(tokensUsed)} /{" "}
                {formatInt(tokenBudget)}). You can still edit code manually.
              </AlertDescription>
            </Alert>
          </div>
        ) : null}
        <Composer
          sessionId={sessionId}
          disabled={exhausted || error?.kind === "budget_exhausted" || error?.kind === "closed"}
          loading={busy}
          placeholder="Describe the function you need. Ctrl+Enter to send."
          hintContext={hintContext}
          onSend={(prompt, hints) => {
            clearError();
            void send(prompt, hints);
          }}
        />
      </div>
    </div>
  );
}
