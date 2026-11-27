"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { expireSession } from "@/app/actions/session";
import { usePaletteAction } from "@/lib/palette/actions";
import { toClosedReason } from "@/lib/stores/workspace";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import type {
  ChallengeDto,
  PublicTestDto,
  SessionDto,
  SessionStateDto,
} from "@/lib/session/queries";
import type { DebugStateDto } from "@/lib/session/debug-summary";
import type { TechniqueFlags } from "@/lib/tokens/types";
import { AssistantPanel } from "./AssistantPanel";
import { ClosingNotice } from "./ClosingNotice";
import { EditorPanel } from "./EditorPanel";
import { HistoryDrawer } from "./HistoryDrawer";
import { ProblemPanel } from "./ProblemPanel";
import { SessionBar } from "./SessionBar";
import { SubmitDialog } from "./SubmitDialog";
import { sessionKey } from "./useGenerate";
import { useAutosave } from "./useAutosave";
import { useIntegrityEvents } from "./useIntegrityEvents";
import { useHydrateRuns, useRunShortcut, useRunTests } from "./useRunTests";
import {
  useWorkspaceStore,
  useWorkspaceStoreApi,
  WorkspaceStoreProvider,
} from "./workspace-store";

const EXPIRE_RETRIES = 10;
const EXPIRE_RETRY_MS = 1500;

type Props = {
  session: SessionDto;
  challenge: ChallengeDto;
  publicTests: PublicTestDto[];
  hiddenTestCount: number;
  debug: DebugStateDto | null;
  /** The admin persona sees the Optimizer; 	echniqueDefaults are the environment's flags. */
  isAdmin: boolean;
  techniqueDefaults: TechniqueFlags;
};

export function WorkspaceShell(props: Props) {
  return (
    <WorkspaceStoreProvider
      init={{
        code: props.session.currentCode,
        tokensUsed: props.session.tokensUsed,
        techniqueFlags: props.techniqueDefaults,
      }}
    >
      <WorkspaceInner {...props} />
    </WorkspaceStoreProvider>
  );
}

async function fetchSessionState(sessionId: string): Promise<SessionStateDto> {
  const response = await fetch(`/api/sessions/${sessionId}`);
  if (!response.ok) {
    throw new Error(`Loading the session failed with status ${response.status}.`);
  }
  const data = (await response.json()) as { session: SessionStateDto };
  return data.session;
}

function WorkspaceInner({
  session,
  challenge,
  publicTests,
  hiddenTestCount,
  debug,
  isAdmin,
}: Props) {
  const store = useWorkspaceStoreApi();
  const router = useRouter();
  const closedReason = useWorkspaceStore((state) => state.closedReason);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [submitOpen, setSubmitOpen] = useState(false);

  const stateQuery = useQuery({
    queryKey: sessionKey(session.id),
    queryFn: () => fetchSessionState(session.id),
    initialData: {
      id: session.id,
      phase: session.phase,
      tokensUsed: session.tokensUsed,
      tokenBudget: session.tokenBudget,
      debug,
    },
    staleTime: Infinity,
  });
  const liveTokens = stateQuery.data.tokensUsed;
  useEffect(() => {
    store.getState().setTokensUsed(liveTokens);
  }, [liveTokens, store]);

  useAutosave(session.id, true);
  const recordPaste = useIntegrityEvents(session.id, true);
  useHydrateRuns(session.id);
  const runTests = useRunTests(session.id, true);
  useRunShortcut(() => void runTests());
  usePaletteAction("run", () => void runTests());
  usePaletteAction("submit", () => setSubmitOpen(true));
  usePaletteAction("history", () => setHistoryOpen(true));

  // The server closed the session (submitted elsewhere, or the deadline passed):
  // re-render the page, which now shows the closed view.
  useEffect(() => {
    if (closedReason) router.refresh();
  }, [closedReason, router]);

  // At 0 the server decides. A client clock that runs ahead gets `expired:
  // false`, so it asks again until the server agrees.
  const expire = useCallback(async () => {
    for (let attempt = 0; attempt < EXPIRE_RETRIES; attempt += 1) {
      try {
        const result = await expireSession(session.id);
        if (!result.ok) return;
        if (result.expired) {
          store.getState().markClosed(toClosedReason(result.reason));
          return;
        }
      } catch {
        // Network failure: try again below.
      }
      await new Promise((resolve) => window.setTimeout(resolve, EXPIRE_RETRY_MS));
    }
  }, [session.id, store]);

  // Ctrl/Cmd+H toggles the history drawer. Monaco has its own command.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() !== "h" ||
        !(event.ctrlKey || event.metaKey) ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      event.preventDefault();
      setHistoryOpen((open) => !open);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  if (closedReason) {
    return (
      <ClosingNotice
        title={closedReason === "submitted" ? "Session submitted" : "Time expired"}
      />
    );
  }

  return (
    <>
      <SessionBar
        title={challenge.title}
        difficulty={challenge.difficulty}
        phase={stateQuery.data.phase}
        deadlineAt={session.deadlineAt}
        tokenBudget={session.tokenBudget}
        interactive
        onExpire={() => void expire()}
        onFlushSoon={() => void store.getState().autosaveFlush?.()}
        actions={
          <>
            <HistoryDrawer
              sessionId={session.id}
              language={session.language}
              open={historyOpen}
              onOpenChange={setHistoryOpen}
            />
            <SubmitDialog
              sessionId={session.id}
              phase={stateQuery.data.phase}
              debug={stateQuery.data.debug}
              open={submitOpen}
              onOpenChange={setSubmitOpen}
            />
          </>
        }
      />
      <div className="h-[calc(100dvh-6rem)] min-h-[480px]">
        <ResizablePanelGroup orientation="horizontal" className="h-full">
          <ResizablePanel defaultSize="28" minSize="20">
            <ProblemPanel
              statementMd={challenge.statementMd}
              publicTests={publicTests}
              hiddenTestCount={hiddenTestCount}
            />
          </ResizablePanel>
          <ResizableHandle />
          <ResizablePanel defaultSize="44" minSize="20">
            <EditorPanel
              sessionId={session.id}
              language={session.language}
              phase={stateQuery.data.phase}
              debug={stateQuery.data.debug}
              publicCount={publicTests.length}
              hiddenCount={hiddenTestCount}
              onPaste={recordPaste}
              onRun={() => void runTests()}
              onOpenHistory={() => setHistoryOpen(true)}
              onOpenSubmit={() => setSubmitOpen(true)}
            />
          </ResizablePanel>
          <ResizableHandle />
          <ResizablePanel defaultSize="28" minSize="20">
            <AssistantPanel
              sessionId={session.id}
              language={session.language}
              tokenBudget={session.tokenBudget}
              statementMd={challenge.statementMd}
              phase={stateQuery.data.phase}
              isAdmin={isAdmin}
            />
          </ResizablePanel>
        </ResizablePanelGroup>
      </div>
    </>
  );
}
