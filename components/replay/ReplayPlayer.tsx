"use client";

import { Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ModeBadge } from "@/components/kit/ModeBadge";
import { PhasePill } from "@/components/workspace/PhasePill";
import { ReadOnlyCode } from "@/components/workspace/LazyReadOnlyCode";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Slider } from "@/components/ui/slider";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { budgetPercent, budgetTone, formatInt } from "@/lib/session/display";
import { compactLine } from "@/lib/tokens/meter";
import { cn } from "@/lib/utils";
import { sound } from "@/lib/audio/sound";
import { formatClock, frameAt, REPLAY_SPEEDS, stepTime, type ReplayData, type ReplaySpeed } from "@/lib/replay/build";

const INDICATOR = { neutral: "bg-foreground/60", amber: "bg-warn", red: "bg-fail" } as const;

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(query.matches);
    const onChange = () => setReduced(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

/**
 * Replays a closed session from stored data: scrub, play at 1x, 4x or 16x, or
 * step between events with the arrow keys. Read-only; nothing is written.
 */
export function ReplayPlayer({ data }: { data: ReplayData }) {
  const [tMs, setTMs] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<ReplaySpeed>(4);
  const reduced = usePrefersReducedMotion();
  const frame = useMemo(() => frameAt(data, tMs), [data, tMs]);
  const tRef = useRef(tMs);
  tRef.current = tMs;

  const seek = useCallback(
    (next: number) => setTMs(Math.max(0, Math.min(data.durationMs, next))),
    [data.durationMs],
  );
  const step = useCallback(
    (dir: 1 | -1) => {
      setPlaying(false);
      sound.click();
      seek(stepTime(data, tRef.current, dir));
    },
    [data, seek],
  );

  // Playback. With reduced motion the clock jumps from event to event once a second instead of sweeping.
  useEffect(() => {
    if (!playing) return;
    if (reduced) {
      const timer = window.setInterval(() => {
        const next = stepTime(data, tRef.current, 1);
        seek(next);
        if (next >= data.durationMs) setPlaying(false);
      }, 1000 / speed);
      return () => window.clearInterval(timer);
    }
    let frameId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const next = tRef.current + (now - last) * speed;
      last = now;
      if (next >= data.durationMs) {
        seek(data.durationMs);
        setPlaying(false);
        return;
      }
      seek(next);
      frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [playing, speed, reduced, data, seek]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      step(1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      step(-1);
    }
  };

  const ticks = data.events.filter((event) => event.kind === "integrity");
  const tone = budgetTone(frame.tokensUsed, data.tokenBudget);
  const run = frame.lastRun;

  return (
    <div className="flex flex-col gap-3" onKeyDown={onKeyDown}>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-card/50 p-2.5 shadow-xs backdrop-blur-xs">
        <div className="flex items-center gap-3">
          <PhasePill phase={frame.phase} />
          <div className="flex items-center gap-2 rounded-md border border-border/60 bg-muted/30 px-2.5 py-1 text-xs">
            <span className="size-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="font-mono font-medium text-foreground" data-testid="replay-clock" aria-live="off">
              {formatClock(tMs)} / {formatClock(data.durationMs)}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label="Previous event"
            onClick={() => step(-1)}
            className="size-8 transition-transform active:scale-95"
          >
            <SkipBack className="size-4" />
          </Button>
          <Button
            type="button"
            size="sm"
            className="h-8 gap-1.5 gradient-accent font-medium text-primary-foreground shadow-xs transition-all hover:opacity-95 active:scale-95"
            onClick={() => {
              if (!playing && tMs >= data.durationMs) seek(0);
              sound.click();
              setPlaying((value) => !value);
            }}
          >
            {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
            {playing ? "Pause" : "Play"}
          </Button>
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label="Next event"
            onClick={() => step(1)}
            className="size-8 transition-transform active:scale-95"
          >
            <SkipForward className="size-4" />
          </Button>
          <div role="group" aria-label="Playback speed" className="ml-2 flex rounded-lg border border-border/60 bg-muted/40 p-0.5">
            {REPLAY_SPEEDS.map((value) => (
              <Button
                key={value}
                type="button"
                size="sm"
                variant={speed === value ? "secondary" : "ghost"}
                aria-pressed={speed === value}
                className={cn(
                  "h-7 px-2 font-mono text-xs transition-all",
                  speed === value && "bg-background shadow-xs font-semibold text-foreground",
                )}
                onClick={() => {
                  sound.click();
                  setSpeed(value);
                }}
              >
                {value}x
              </Button>
            ))}
          </div>
        </div>
      </div>

      <div className="relative h-16 rounded-xl border border-border/70 bg-card/60 px-4 pt-7 shadow-xs backdrop-blur-xs" aria-label="Session timeline">
        {data.injectionMs !== null ? (
          <div
            className="pointer-events-none absolute top-0 bottom-0 z-10 border-l-2 border-warn"
            style={{ left: `calc(1rem + (100% - 2rem) * ${data.injectionMs / data.durationMs})` }}
          >
            <span className="absolute top-1 left-1.5 rounded-xs border border-warn/30 bg-warn/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold whitespace-nowrap text-warn-ink shadow-xs">
              Defect introduced
            </span>
          </div>
        ) : null}
        {ticks.map((tick) => (
          <Tooltip key={tick.id}>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={`${tick.label} at ${formatClock(tick.tMs)}`}
                onClick={() => seek(tick.tMs)}
                className="group absolute bottom-1.5 h-4 w-4 -translate-x-1/2 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                style={{ left: `calc(1rem + (100% - 2rem) * ${tick.tMs / data.durationMs})` }}
              >
                <span className="mx-auto block h-3 w-0.5 rounded-full bg-muted-foreground/50 transition-colors group-hover:bg-primary group-hover:h-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent>
              <span className="font-mono">{formatClock(tick.tMs)}</span> · {tick.label}
            </TooltipContent>
          </Tooltip>
        ))}
        <Slider
          aria-label="Replay position"
          min={0}
          max={data.durationMs}
          step={1000}
          value={[tMs]}
          onValueChange={([next]) => {
            setPlaying(false);
            seek(next ?? 0);
          }}
        />
      </div>

      <div className="grid h-[520px] grid-cols-[1fr_360px] overflow-hidden rounded-xl border border-border/80 bg-card/50 shadow-md backdrop-blur-xs">
        <div className="flex min-h-0 flex-col border-r border-border" data-testid="replay-code">
          <div className="flex h-9 shrink-0 items-center justify-between border-b border-border/60 bg-muted/20 px-3 text-xs">
            <div className="flex items-center gap-2 font-mono text-muted-foreground">
              <span className="size-2 rounded-full bg-primary/70" />
              <span>solution.{data.language === "python" ? "py" : "js"}</span>
            </div>
            <span className="font-mono text-[11px] text-muted-foreground">
              {frame.code.split("\n").length} lines · {data.language}
            </span>
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            {frame.code === "" ? (
              <p className="px-3 py-3 text-sm text-muted-foreground">No code yet at {formatClock(tMs)}.</p>
            ) : (
              <ReadOnlyCode code={frame.code} language={data.language} />
            )}
          </div>
        </div>
        <div className="flex min-h-0 flex-col divide-y divide-border">
          <section
            aria-label="Transcript"
            tabIndex={0}
            className="min-h-0 flex-1 overflow-y-auto p-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-xs font-semibold tracking-wide uppercase text-muted-foreground">
                Transcript
              </h2>
              <span className="rounded-full bg-muted/50 px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
                {frame.transcript.length} prompts
              </span>
            </div>
            {frame.transcript.length === 0 ? (
              <p className="text-sm text-muted-foreground">No prompts sent yet.</p>
            ) : (
              <ol className="flex flex-col gap-2">
                {frame.transcript.map((turn) => (
                  <li key={turn.id} className="flex flex-col gap-1.5 rounded-lg border border-border/60 bg-background/40 p-2.5 transition-colors hover:border-border">
                    <span className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
                      <span className="font-semibold text-foreground">#{turn.turnIndex + 1}</span> · {formatClock(turn.tMs)} · {formatInt(turn.tokens)} tok
                      <span className="ml-auto"><ModeBadge mode={turn.assistantMode} /></span>
                    </span>
                    <p className="text-xs leading-relaxed break-words whitespace-pre-wrap text-foreground/90">{turn.prompt}</p>
                  </li>
                ))}
              </ol>
            )}
          </section>
          <section
            aria-label="Last run"
            tabIndex={0}
            className="max-h-48 shrink-0 overflow-y-auto p-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <h2 className="mb-2 text-xs font-semibold tracking-wide uppercase text-muted-foreground">Last run</h2>
            {run === null ? (
              <p className="text-sm text-muted-foreground">No runs yet.</p>
            ) : (
              <>
                <p className="mb-1.5 font-mono text-xs font-medium text-foreground">
                  Run {run.runNumber}: {run.passed}/{run.total} passed{run.isBaseline ? " (defect baseline)" : ""}
                </p>
                <ul className="flex flex-col gap-1">
                  {run.results.map((result) => (
                    <li key={result.name} className="flex items-center gap-2 rounded-xs bg-muted/20 px-2 py-1 font-mono text-xs">
                      <span className={cn("size-2 shrink-0 rounded-full", result.passed ? "bg-pass shadow-xs shadow-pass/40" : "bg-fail shadow-xs shadow-fail/40")} aria-hidden="true" />
                      <span className="truncate">{result.name}</span>
                      <span className="ml-auto text-[11px] text-muted-foreground">{result.visibility}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
          <section aria-label="Token meter" className="shrink-0 p-3 bg-muted/10">
            <div className="flex items-center justify-between">
              <p className={cn("font-mono text-xs font-medium text-muted-foreground", tone === "amber" && "text-warn-ink", tone === "red" && "text-fail")}>
                Tokens {compactLine(frame.tokensUsed, data.tokenBudget)}
              </p>
              <span className="font-mono text-xs text-muted-foreground">
                {budgetPercent(frame.tokensUsed, data.tokenBudget)}%
              </span>
            </div>
            <Progress
              value={budgetPercent(frame.tokensUsed, data.tokenBudget)}
              aria-label={`${budgetPercent(frame.tokensUsed, data.tokenBudget)}% of the token budget used`}
              className="mt-1.5 h-1.5 rounded-full"
              indicatorClassName={INDICATOR[tone]}
            />
          </section>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Left and right arrow keys step between events. Reconstructed from {data.events.length} stored events; nothing is
        recorded for the replay.
      </p>
    </div>
  );
}
