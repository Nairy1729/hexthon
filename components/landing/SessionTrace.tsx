"use client";

import { Pause, Play } from "lucide-react";
import { useAnimate, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { excerpt } from "@/lib/landing/excerpt";
import { DURATION_S, FINAL_T, PROMPT_CHARS, frameAt, timecode, type TimelineShape } from "@/lib/landing/timeline";
import type { Trace } from "@/lib/landing/traceSchema";
import { cn } from "@/lib/utils";
import { ScoreRing } from "./ScoreRing";
import { TracePhasePill } from "./TracePhasePill";
import { TraceTestRow } from "./TraceTestRow";
import { TraceTokenMeter } from "./TraceTokenMeter";

const CAPTION = "Replay of a real scored session";

function indentOf(line: string): number {
  return line.length - line.trimStart().length;
}

/**
 * The hero replay: a 14 s loop of Priya Natarajan's real session (prompt, run,
 * injected defect, debug prompt, fix, scorecard). A motion clock from
 * `useAnimate` drives `frameAt`, a pure function, so pausing is pausing the
 * clock. Under reduced motion it shows the settled last frame and runs nothing.
 */
export function SessionTrace({
  challenge,
  session,
  final = false,
}: {
  challenge: Trace["challenge"];
  session: Trace["priya"];
  /** `/?trace=final`: render the settled last frame, the same path as reduced motion. */
  final?: boolean;
}) {
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const reduced = useReducedMotion();
  const [mode, setMode] = useState<"pending" | "animated" | "static">(final ? "static" : "pending");
  const [t, setT] = useState(final ? FINAL_T : 0);
  const [hovered, setHovered] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const clock = useRef<{ pause: () => void; play: () => void; stop: () => void } | null>(null);

  const prompts = useMemo(() => [excerpt(session.prompts[0].text, PROMPT_CHARS[0]), excerpt(session.prompts[1].text, PROMPT_CHARS[1])] as const, [session]);
  const indent = useMemo(() => Math.min(...session.code.generated.map(indentOf)), [session]);
  const shape = useMemo<TimelineShape>(
    () => ({
      testCount: session.tests.length,
      failing: session.baselineFailing.map((name) => session.tests.findIndex((test) => test.name === name)).filter((index) => index >= 0),
      tokensAfterTurn: [session.tokensPerTurn[0], session.tokensPerTurn[0] + session.tokensPerTurn[1]],
      componentCount: session.components.length,
      codeLines: session.code.generated.length,
      promptChars: [prompts[0].length, prompts[1].length],
    }),
    [session, prompts],
  );

  useEffect(() => {
    if (final) return;
    if (reduced === null) return;
    setMode(reduced ? "static" : "animated");
  }, [reduced, final]);

  useEffect(() => {
    if (mode === "static") {
      setT(FINAL_T);
      return;
    }
    if (mode !== "animated") return;
    const controls = animate(0, DURATION_S, {
      duration: DURATION_S,
      ease: "linear",
      repeat: Infinity,
      onUpdate: (value: number) => setT(Math.round(value * 30) / 30),
    });
    clock.current = controls;
    return () => {
      controls.stop();
      clock.current = null;
    };
  }, [mode, animate]);

  const paused = userPaused || hovered;
  useEffect(() => {
    if (paused) clock.current?.pause();
    else clock.current?.play();
  }, [paused]);

  const frame = frameAt(t, shape);
  const animated = mode === "animated";
  const defectIndex = session.diff.defectLine;
  const added = session.diff.lines.find((line) => line.kind === "add");
  const showSecond = frame.typed[1] > 0;
  const typedText = showSecond ? prompts[1].slice(0, frame.typed[1]) : prompts[0].slice(0, frame.typed[0]);
  const failCount = frame.rows.filter((row) => row === "fail").length;
  const passCount = frame.rows.filter((row) => row === "pass").length;
  const shownTotal = Math.round(frame.ring * session.total);
  const showScore = frame.phase === "submitted";

  return (
    <figure className="flex w-[560px] max-w-full flex-col gap-2">
      <div
        ref={scope}
        role="group"
        aria-label={CAPTION}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className="relative flex aspect-[7/5] w-full flex-col overflow-hidden rounded-xl border border-border/80 bg-card shadow-2xl transition-all duration-300 hover:border-primary/40 hover:shadow-primary/10"
      >
        <div className="flex h-9 shrink-0 items-center gap-2 border-b border-border/80 bg-muted/25 px-3">
          <div className="mr-1 flex items-center gap-1.5" aria-hidden="true">
            <span className="size-2.5 rounded-full bg-rose-500/80" />
            <span className="size-2.5 rounded-full bg-amber-500/80" />
            <span className="size-2.5 rounded-full bg-emerald-500/80" />
          </div>
          <TracePhasePill phase={frame.phase} />
          <span className="min-w-0 truncate font-mono text-xs text-muted-foreground">
            {challenge.slug} · {challenge.language}
          </span>
          <span className="ml-auto font-mono text-xs tabular-nums text-muted-foreground">{timecode(frame.t)}</span>
          {animated ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-pressed={userPaused}
              aria-label={userPaused ? "Play the session replay" : "Pause the session replay"}
              onClick={() => setUserPaused((value) => !value)}
            >
              {userPaused ? <Play /> : <Pause />}
            </Button>
          ) : null}
        </div>

        <div aria-hidden="true" className="flex min-h-0 flex-1 flex-col" style={{ opacity: animated ? frame.opacity : 1 }}>
          <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,0.62fr)]">
            <div className="relative flex min-w-0 flex-col border-r border-border">
              <div className="flex h-[72px] shrink-0 flex-col gap-1 border-b border-border px-3 py-2">
                <span className="font-mono text-[11px] text-muted-foreground">
                  Prompt {showSecond ? "2 · debug" : "1"}
                </span>
                <p className="line-clamp-3 font-mono text-xs leading-4 break-words">{typedText}</p>
              </div>
              <div className="relative min-h-0 flex-1 overflow-hidden px-3 py-2">
                {frame.skeleton ? (
                  <div className="flex flex-col gap-2">
                    {[78, 62, 70, 48, 66, 54].map((width, i) => (
                      <Skeleton key={i} className="h-2" style={{ width: `${width}%` }} />
                    ))}
                  </div>
                ) : (
                  <pre className="font-mono text-[11px] leading-[18px]">
                    {session.code.generated.slice(0, frame.codeLines).map((line, i) => {
                      const text =
                        i === defectIndex
                          ? frame.defect === "broken"
                            ? added?.text ?? line
                            : frame.defect === "fixed"
                              ? (session.code.fixed[i] ?? line)
                              : line
                          : line;
                      const struck = i === defectIndex && frame.defect === "broken" && !added;
                      return (
                        <div
                          key={i}
                          className={cn(
                            "-mx-3 flex px-3 whitespace-pre transition-colors",
                            i === defectIndex && frame.defect === "broken" && "bg-fail/10 text-fail",
                            i === defectIndex && frame.defect === "fixed" && "bg-pass/10 text-pass",
                          )}
                        >
                          <span className="w-5 shrink-0 text-muted-foreground">{i + 1}</span>
                          <span className={cn("min-w-0 truncate", struck && "line-through")}>{text.slice(indent)}</span>
                        </div>
                      );
                    })}
                  </pre>
                )}
                {frame.diff ? (
                  <div className="absolute inset-x-0 bottom-0 border-t border-border bg-card">
                    <pre className="font-mono text-[11px] leading-[18px]">
                      {session.diff.lines.map((line, i) => (
                        <div
                          key={i}
                          className={cn(
                            "flex px-3 whitespace-pre",
                            line.kind === "remove" && "bg-fail/10 text-fail",
                            line.kind === "add" && "bg-pass/10 text-pass",
                            line.kind === "context" && "text-muted-foreground",
                          )}
                        >
                          <span className="w-4 shrink-0">{line.kind === "remove" ? "-" : line.kind === "add" ? "+" : " "}</span>
                          <span className="min-w-0 truncate">{line.text.slice(indent)}</span>
                        </div>
                      ))}
                    </pre>
                  </div>
                ) : null}
              </div>
            </div>

            <div className="flex min-w-0 flex-col gap-2 px-3 py-2">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-semibold">Tests</span>
                <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                  {passCount}/{session.tests.length}
                </span>
              </div>
              <ul className="-mx-1.5 flex flex-col">
                {session.tests.map((test, i) => (
                  <TraceTestRow key={test.name} name={test.name} visibility={test.visibility} state={frame.rows[i] ?? "idle"} />
                ))}
              </ul>
              <div className="mt-auto">
                <TraceTokenMeter used={frame.tokens} budget={session.tokenBudget} />
              </div>
            </div>
          </div>

          <div className="relative h-[120px] shrink-0 border-t border-border">
            {frame.banner ? (
              <div className="absolute inset-0 flex flex-col justify-center gap-1 border-l-2 border-l-fail bg-fail/10 px-3">
                <span className="text-xs font-semibold text-fail">
                  Defect introduced: {failCount} of {session.tests.length} tests fail
                </span>
                <span className="font-mono text-[11px] text-fail">{session.baselineFailing.join(", ")}</span>
              </div>
            ) : null}
            {showScore ? (
              <div className="flex h-full flex-col justify-center gap-2 px-3">
                <div className="flex items-center gap-3">
                  <ScoreRing value={frame.ring * session.total} shown={shownTotal} toneTotal={session.total} />
                  <ul className="flex min-w-0 flex-1 flex-col gap-1">
                    {session.components.map((component, i) => {
                      const shown = Math.round((frame.bars[i] ?? 0) * component.score);
                      return (
                        <li key={component.key} className="grid grid-cols-[7.5rem_1fr_3.5rem] items-center gap-2">
                          <span className="truncate text-[11px]">{component.label}</span>
                          <Progress value={((frame.bars[i] ?? 0) * component.score * 100) / component.max} className="h-1" indicatorClassName="bg-pass" />
                          <span className="text-right font-mono text-[11px] tabular-nums text-muted-foreground">
                            {shown}/{component.max}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
                <p className={cn("line-clamp-2 font-mono text-[11px] leading-4 text-muted-foreground transition-opacity", frame.evidence ? "opacity-100" : "opacity-0")}>
                  {session.evidence.evidence}
                </p>
              </div>
            ) : null}
          </div>
        </div>

        <span className="sr-only">
          {session.name} scored {session.total} of 100 on {challenge.title}: {session.tests.length} tests passed, a defect failed {session.baselineFailing.length} of them, a debug prompt fixed it. {session.evidence.evidence}
        </span>
      </div>
      <figcaption
        aria-live="polite"
        className={cn("h-4 font-mono text-xs text-muted-foreground transition-opacity", paused && animated ? "opacity-100" : "opacity-0")}
      >
        {CAPTION}
        {userPaused ? " · paused" : ""}
      </figcaption>
    </figure>
  );
}


