"use client";

import { animate, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import type { PublicStats } from "@/lib/landing/stats";

const ITEMS: Array<{ key: keyof PublicStats; label: string }> = [
  { key: "publishedChallenges", label: "challenges" },
  { key: "scoredSessions", label: "scored sessions" },
  { key: "defectTemplates", label: "defect templates" },
  { key: "scoredCriteria", label: "scored criteria" },
];

/** The mono stats line. Counts up from 0 on load; under reduced motion it shows the final numbers. */
export function StatsLine({ stats }: { stats: PublicStats | null }) {
  const reduced = useReducedMotion();
  const [progress, setProgress] = useState(1);

  useEffect(() => {
    if (!stats || reduced !== false) return;
    setProgress(0);
    const controls = animate(0, 1, { duration: 1.2, ease: "easeOut", onUpdate: setProgress });
    return () => controls.stop();
  }, [stats, reduced]);

  if (!stats) {
    return <p className="font-mono text-xs text-muted-foreground">Live counts unavailable: the database did not answer.</p>;
  }
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-muted-foreground">
      {ITEMS.map((item) => (
        <span key={item.key}>
          <span className="tabular-nums text-foreground">{Math.round(stats[item.key] * progress)}</span> {item.label}
        </span>
      ))}
    </p>
  );
}
