"use client";

import { useEffect, useRef, useState } from "react";
import { formatInt, formatNumber, formatPct } from "@/lib/format/number";
import { useReducedMotion } from "./hooks";
import { MOUNT_ANIMATION_MS } from "./theme";

export type CountUpFormat = "int" | "decimal" | "pct";

function render(value: number, format: CountUpFormat, digits: number): string {
  if (format === "int") return formatInt(value);
  if (format === "pct") return formatPct(value, digits);
  return formatNumber(value, digits);
}

/**
 * A number that counts up from 0 once, on first mount. The server renders the final value, later
 * value changes jump straight to it, and reduced motion always shows the final value.
 */
export function CountUp({
  value,
  format = "int",
  digits = 1,
}: {
  value: number | null;
  format?: CountUpFormat;
  digits?: number;
}) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState<number | null>(value);
  const done = useRef(false);

  useEffect(() => {
    if (value === null || reduced || done.current) {
      setShown(value);
      return;
    }
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, (now - start) / MOUNT_ANIMATION_MS);
      setShown(value * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(step);
      else done.current = true;
    });
    return () => cancelAnimationFrame(frame);
  }, [value, reduced]);

  return <>{shown === null ? "—" : render(shown, format, digits)}</>;
}
