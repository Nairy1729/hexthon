"use client";

import { useQuery } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { recomputeScore } from "@/app/actions/scorecard";
import { setPersona } from "@/app/actions/persona";
import { downloadFile } from "@/components/evaluator/download";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { dispatchPaletteAction } from "@/lib/palette/actions";
import { contextFor, NAVIGATE, SHORTCUTS } from "@/lib/palette/context";
import type { Persona } from "@/lib/persona";

type SessionHit = { id: string; candidateName: string; challengeTitle: string; phase: string; total: number | null };

async function fetchSessions(): Promise<SessionHit[]> {
  const response = await fetch("/api/palette/sessions");
  if (!response.ok) return [];
  return ((await response.json()) as { sessions: SessionHit[] }).sessions;
}

const PERSONAS: Persona[] = ["admin", "candidate", "evaluator"];

/**
 * Cmd/Ctrl+K anywhere. Navigate, jump to a session by candidate or challenge,
 * and run the actions that belong to the page in front.
 */
export function CommandPalette({ persona }: { persona: Persona }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<"root" | "shortcuts">("root");
  const router = useRouter();
  const pathname = usePathname();
  const { resolvedTheme, setTheme } = useTheme();
  const context = contextFor(pathname);
  const canSeeSessions = persona !== "candidate";

  const sessions = useQuery({
    queryKey: ["palette", "sessions"],
    queryFn: fetchSessions,
    enabled: open && canSeeSessions,
    staleTime: 15_000,
  });

  // Capture phase: Monaco treats Ctrl+K as the start of a chord and would swallow it.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
      event.preventDefault();
      event.stopPropagation();
      setPage("root");
      setOpen((value) => !value);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);

  const run = useCallback((action: () => void) => {
    setOpen(false);
    // Let the dialog release focus first, so the action's own dialog or drawer can take it.
    window.setTimeout(action, 60);
  }, []);

  const go = (href: string) => run(() => router.push(href));

  return (
    <CommandDialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setPage("root");
      }}
    >
      <CommandInput placeholder={page === "shortcuts" ? "Filter shortcuts" : "Search pages, sessions and actions"} />
      <CommandList>
        <CommandEmpty>0 results. Try a candidate name, a challenge, or an action.</CommandEmpty>
        {page === "shortcuts" ? (
          <CommandGroup heading="Keyboard shortcuts">
            {SHORTCUTS.map((shortcut) => (
              <CommandItem key={shortcut.keys} value={`${shortcut.keys} ${shortcut.label}`} onSelect={() => setPage("root")}>
                {shortcut.label}
                <CommandShortcut>{shortcut.keys}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : (
          <>
            <CommandGroup heading="Navigate">
              {NAVIGATE.filter((target) => target.personas.includes(persona)).map((target) => (
                <CommandItem key={target.href} value={`go ${target.label}`} onSelect={() => go(target.href)}>
                  {target.label}
                </CommandItem>
              ))}
            </CommandGroup>

            {canSeeSessions ? (
              <>
                <CommandSeparator />
                <CommandGroup heading="Sessions">
                  {sessions.isLoading ? (
                    <CommandItem disabled value="loading sessions">
                      Loading sessions
                    </CommandItem>
                  ) : (sessions.data ?? []).length === 0 ? (
                    <CommandItem disabled value="no sessions">
                      0 sessions yet
                    </CommandItem>
                  ) : (
                    (sessions.data ?? []).map((session) => (
                      <CommandItem
                        key={session.id}
                        value={`session ${session.candidateName} ${session.challengeTitle} ${session.id}`}
                        onSelect={() => go(`/evaluator/sessions/${session.id}`)}
                      >
                        <span className="truncate">{session.candidateName}</span>
                        <span className="truncate text-muted-foreground">{session.challengeTitle}</span>
                        <CommandShortcut>{session.total === null ? session.phase.replace("_", " ") : `${session.total} / 100`}</CommandShortcut>
                      </CommandItem>
                    ))
                  )}
                </CommandGroup>
              </>
            ) : null}

            <CommandSeparator />
            <CommandGroup heading="Actions">
              {context.kind === "workspace" ? (
                <>
                  <CommandItem value="action run tests" onSelect={() => run(() => dispatchPaletteAction("run"))}>
                    Run tests
                    <CommandShortcut>Ctrl+Enter</CommandShortcut>
                  </CommandItem>
                  <CommandItem value="action submit solution" onSelect={() => run(() => dispatchPaletteAction("submit"))}>
                    Submit
                  </CommandItem>
                  <CommandItem value="action open history" onSelect={() => run(() => dispatchPaletteAction("history"))}>
                    Open history
                    <CommandShortcut>Ctrl+H</CommandShortcut>
                  </CommandItem>
                </>
              ) : null}
              {context.kind === "scorecard" && context.sessionId ? (
                <>
                  <CommandItem value="action print save pdf" onSelect={() => run(() => window.print())}>
                    Print / Save PDF
                  </CommandItem>
                  {persona !== "candidate" ? (
                    <>
                      <CommandItem value="action open history replay" onSelect={() => go(`/evaluator/sessions/${context.sessionId}/replay`)}>
                        Open replay
                      </CommandItem>
                      <CommandItem
                        value="action export xlsx"
                        onSelect={() =>
                          run(async () => {
                            const result = await downloadFile(`/api/export/sessions.xlsx?ids=${context.sessionId}`);
                            if (result.ok) toast.success(`Saved ${result.filename}`);
                            else toast.error(result.message);
                          })
                        }
                      >
                        Export .xlsx
                      </CommandItem>
                      <CommandItem
                        value="action recompute score"
                        onSelect={() =>
                          run(async () => {
                            const result = await recomputeScore(context.sessionId ?? "");
                            if (result.ok) {
                              toast.success(`Recomputed: score version ${result.version}`);
                              router.refresh();
                            } else {
                              toast.error("Recompute failed. Open the scorecard to see why.");
                            }
                          })
                        }
                      >
                        Recompute score
                      </CommandItem>
                    </>
                  ) : null}
                </>
              ) : null}
              <CommandItem value="action toggle theme dark light" onSelect={() => run(() => setTheme(resolvedTheme === "dark" ? "light" : "dark"))}>
                Toggle theme
              </CommandItem>
              {PERSONAS.filter((value) => value !== persona).map((value) => (
                <CommandItem key={value} value={`action switch persona ${value}`} onSelect={() => run(() => void setPersona(value))}>
                  Switch persona to {value}
                </CommandItem>
              ))}
              <CommandItem value="action keyboard shortcuts help" onSelect={() => setPage("shortcuts")}>
                Keyboard shortcuts
                <CommandShortcut>Ctrl+K</CommandShortcut>
              </CommandItem>
            </CommandGroup>
          </>
        )}
      </CommandList>
    </CommandDialog>
  );
}
