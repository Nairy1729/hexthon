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
            "inline-flex h-6 items-center gap-1.5 rounded-md border border-border px-2 font-mono text-xs",
            red ? "text-fail" : amber ? "text-warn-ink" : "text-muted-foreground",
            className,
          )}
        >
          <span
            aria-hidden="true"
            className={cn("size-1.5 rounded-full", red ? "bg-fail" : amber ? "bg-warn" : report ? "bg-pass" : "bg-muted-foreground")}
          />
          {label}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-72">{detail}</TooltipContent>
    </Tooltip>
  );
}
