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
import {
  formatClock,
  frameAt,
  REPLAY_SPEEDS,
  stepTime,
  type ReplayData,
  type ReplaySpeed,
} from "@/lib/replay/build";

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
      <div className="flex flex-wrap items-center gap-3">
        <PhasePill phase={frame.phase} />
        <span className="font-mono text-sm" data-testid="replay-clock" aria-live="off">
          {formatClock(tMs)} / {formatClock(data.durationMs)}
        </span>
        <div className="ml-auto flex items-center gap-1">
          <Button type="button" size="icon" variant="outline" aria-label="Previous event" onClick={() => step(-1)}>
            <SkipBack />
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              if (!playing && tMs >= data.durationMs) seek(0);
              setPlaying((value) => !value);
            }}
          >
            {playing ? <Pause /> : <Play />}
            {playing ? "Pause" : "Play"}
          </Button>
          <Button type="button" size="icon" variant="outline" aria-label="Next event" onClick={() => step(1)}>
            <SkipForward />
          </Button>
          <div role="group" aria-label="Playback speed" className="ml-2 flex">
            {REPLAY_SPEEDS.map((value) => (
              <Button
                key={value}
                type="button"
                size="sm"
                variant={speed === value ? "secondary" : "outline"}
                aria-pressed={speed === value}
                className="font-mono"
                onClick={() => setSpeed(value)}
              >
                {value}x
              </Button>
            ))}
          </div>
        </div>
      </div>

      <div className="relative h-14 border border-border px-3 pt-6" aria-label="Session timeline">
        {data.injectionMs !== null ? (
          <div
            className="pointer-events-none absolute top-0 bottom-0 border-l border-warn"
            style={{ left: `calc(0.75rem + (100% - 1.5rem) * ${data.injectionMs / data.durationMs})` }}
          >
            <span className="absolute top-0.5 left-1 font-mono text-xs whitespace-nowrap text-warn-ink">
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
                className="absolute bottom-1 h-3 w-3 -translate-x-1/2 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                style={{ left: `calc(0.75rem + (100% - 1.5rem) * ${tick.tMs / data.durationMs})` }}
              >
                <span className="mx-auto block h-3 w-px bg-muted-foreground" />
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

      <div className="grid h-[480px] grid-cols-[1fr_360px] border border-border">
        <div className="min-h-0 border-r border-border" data-testid="replay-code">
          {frame.code === "" ? (
            <p className="px-3 py-3 text-sm text-muted-foreground">No code yet at {formatClock(tMs)}.</p>
          ) : (
            <ReadOnlyCode code={frame.code} language={data.language} />
          )}
        </div>
        <div className="flex min-h-0 flex-col divide-y divide-border">
          <section
            aria-label="Transcript"
            tabIndex={0}
            className="min-h-0 flex-1 overflow-y-auto p-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <h2 className="mb-2 text-xs font-medium text-muted-foreground">
              Transcript <span className="font-mono">({frame.transcript.length} prompts)</span>
            </h2>
            {frame.transcript.length === 0 ? (
              <p className="text-sm text-muted-foreground">No prompts sent yet.</p>
            ) : (
              <ol className="flex flex-col gap-2">
                {frame.transcript.map((turn) => (
                  <li key={turn.id} className="flex flex-col gap-1 border-l-2 border-info pl-2">
                    <span className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
                      #{turn.turnIndex + 1} · {formatClock(turn.tMs)} · {formatInt(turn.tokens)} tok
                      <ModeBadge mode={turn.assistantMode} />
                    </span>
                    <p className="text-sm break-words whitespace-pre-wrap">{turn.prompt}</p>
                  </li>
                ))}
              </ol>
            )}
          </section>
          <section
            aria-label="Last run"
            tabIndex={0}
            className="max-h-44 shrink-0 overflow-y-auto p-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <h2 className="mb-2 text-xs font-medium text-muted-foreground">Last run</h2>
            {run === null ? (
              <p className="text-sm text-muted-foreground">No runs yet.</p>
            ) : (
              <>
                <p className="mb-1 font-mono text-sm">
                  Run {run.runNumber}: {run.passed}/{run.total} passed{run.isBaseline ? " (defect baseline)" : ""}
                </p>
                <ul className="flex flex-col gap-0.5">
                  {run.results.map((result) => (
                    <li key={result.name} className="flex items-center gap-2 font-mono text-xs">
                      <span className={cn("size-1.5 shrink-0", result.passed ? "bg-pass" : "bg-fail")} aria-hidden="true" />
                      <span className="truncate">{result.name}</span>
                      <span className="ml-auto text-muted-foreground">{result.visibility}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
          <section aria-label="Token meter" className="shrink-0 p-3">
            <p className={cn("font-mono text-xs text-muted-foreground", tone === "amber" && "text-warn-ink", tone === "red" && "text-fail")}>
              Tokens {compactLine(frame.tokensUsed, data.tokenBudget)}
            </p>
            <Progress
              value={budgetPercent(frame.tokensUsed, data.tokenBudget)}
              aria-label={`${budgetPercent(frame.tokensUsed, data.tokenBudget)}% of the token budget used`}
              className="mt-1 h-1"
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
