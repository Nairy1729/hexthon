"use client";

import { useEffect, useState } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SERVICE_FAILURE_EVENT } from "@/lib/health/client";
import type { HealthPart } from "@/lib/health/executor";
import { describeHealth, type HealthReport } from "@/lib/health/report";
import { cn } from "@/lib/utils";

const POLL_MS = 30_000;

const PART_TEXT: Record<HealthPart, string> = {
  database: "Database unreachable",
  ai: "AI provider not configured",
  executor: "Code executor unavailable",
};

/**
 * Service health, polled every 30 s. Turns red the moment any mutation answers
 * 503, and the tooltip names the failing part.
 */
export function HealthPill({ className }: { className?: string }) {
  const [report, setReport] = useState<HealthReport | null>(null);
  const [failure, setFailure] = useState<HealthPart | null>(null);
  const [unreachable, setUnreachable] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      try {
        const response = await fetch("/api/health", { cache: "no-store" });
        const next = (await response.json()) as HealthReport;
        if (cancelled) return;
        setReport(next);
        setUnreachable(false);
        if (next.status === "ok") setFailure(null);
      } catch {
        if (!cancelled) setUnreachable(true);
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), POLL_MS);
    const onFailure = (event: Event) => {
      setFailure((event as CustomEvent<HealthPart>).detail);
      void poll();
    };
    window.addEventListener(SERVICE_FAILURE_EVENT, onFailure);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener(SERVICE_FAILURE_EVENT, onFailure);
    };
  }, []);

  const red = unreachable || failure !== null || report?.status === "down";
  const amber = !red && report?.status === "degraded";
  const label = red ? "Service error" : amber ? "Degraded" : report ? "All systems ok" : "Checking";
  const detail = unreachable
    ? "The server did not answer /api/health"
    : failure
      ? PART_TEXT[failure]
      : describeHealth(report);

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          role="status"
          tabIndex={0}
          className={cn(
            "inline-flex h-7 items-center gap-2 rounded-full border border-border/80 bg-background/50 px-2.5 font-mono text-xs shadow-2xs backdrop-blur-xs transition-colors hover:border-border",
            red ? "text-fail border-fail/30" : amber ? "text-warn-ink border-warn/30" : "text-muted-foreground",
            className,
          )}
        >
          <span className="relative flex size-2 items-center justify-center">
            {report && !red && !amber ? (
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-pass opacity-75" />
            ) : null}
            <span
              aria-hidden="true"
              className={cn(
                "relative inline-flex size-1.5 rounded-full",
                red ? "bg-fail shadow-xs shadow-fail/40" : amber ? "bg-warn shadow-xs shadow-warn/40" : report ? "bg-pass shadow-xs shadow-pass/40" : "bg-muted-foreground",
              )}
            />
          </span>
          {label}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-72">{detail}</TooltipContent>
    </Tooltip>
  );
}
