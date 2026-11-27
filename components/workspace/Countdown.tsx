"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { countdownTone, formatCountdown, isFlushDue } from "@/lib/session/display";

export function Countdown({
  deadlineAt,
  onExpire,
  onFlushSoon,
}: {
  deadlineAt: string | null;
  /** Called once when the remaining time reaches 0. */
  onExpire?: () => void;
  /** Called once when 3 seconds or less remain, so a pending autosave goes out in time. */
  onFlushSoon?: () => void;
}) {
  // Null until mounted so the server and first client render agree.
  const [now, setNow] = useState<number | null>(null);
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;
  const fired = useRef(false);
  const onFlushSoonRef = useRef(onFlushSoon);
  onFlushSoonRef.current = onFlushSoon;
  const flushed = useRef(false);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  const expired =
    deadlineAt !== null && now !== null && new Date(deadlineAt).getTime() - now <= 0;
  const flushDue =
    deadlineAt !== null && now !== null && isFlushDue(new Date(deadlineAt).getTime() - now);
  useEffect(() => {
    if (flushDue && !flushed.current) {
      flushed.current = true;
      onFlushSoonRef.current?.();
    }
  }, [flushDue]);

  useEffect(() => {
    if (expired && !fired.current) {
      fired.current = true;
      onExpireRef.current?.();
    }
  }, [expired]);

  if (!deadlineAt) {
    return <span className="font-mono text-xs text-muted-foreground">--:--</span>;
  }
  if (now === null) {
    return (
      <span className="font-mono text-xs text-muted-foreground" aria-label="Time remaining">
        --:--
      </span>
    );
  }

  const remaining = new Date(deadlineAt).getTime() - now;
  if (remaining <= 0) {
    return (
      <span className="font-mono text-xs font-medium text-red-600 dark:text-red-400">
        Time up
      </span>
    );
  }
  const tone = countdownTone(remaining);
  return (
    <span
      className={cn(
        "font-mono text-sm font-medium tabular-nums",
        tone === "amber" && "text-amber-600 dark:text-amber-400",
        tone === "red" && "text-red-600 dark:text-red-400",
      )}
      aria-label="Time remaining"
    >
      {formatCountdown(remaining)}
    </span>
  );
}
