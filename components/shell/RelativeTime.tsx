"use client";

import { useEffect, useState } from "react";
import { formatRelativeTime } from "@/lib/execution/display";

/** Renders "3 min ago" after mount, so the server and client markup match. */
export function RelativeTime({ iso, className }: { iso: string; className?: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <time dateTime={iso} title={new Date(iso).toLocaleString("en-US")} className={className}>
      {now === null ? "\u00a0" : formatRelativeTime(iso, now)}
    </time>
  );
}
