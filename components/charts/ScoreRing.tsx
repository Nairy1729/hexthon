import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

export type RingSize = 96 | 64 | 48;

const VIEWBOX = 100;
const STROKE_PX: Record<RingSize, number> = { 96: 8, 64: 6, 48: 4 };

/**
 * A 0 to 100 ring drawn in a fixed 100-unit viewBox and scaled to `size`, so the stroke renders at
 * 8, 6 or 4px. The arc fills once in 600ms (`ledger-ring-arc`), with no animation under reduced motion.
 */
export function ScoreRing({
  value,
  size,
  toneClassName,
  label,
  children,
}: {
  value: number;
  size: RingSize;
  /** A status stroke class, e.g. `stroke-pass`. */
  toneClassName: string;
  label: string;
  children?: ReactNode;
}) {
  const stroke = (STROKE_PX[size] * VIEWBOX) / size;
  const radius = (VIEWBOX - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, value));
  const offset = circumference * (1 - clamped / 100);
  const center = VIEWBOX / 2;
  return (
    <div className="ledger-ring relative shrink-0" style={{ width: size, height: size }}>
      <svg className="size-full print:hidden" viewBox={`0 0 ${VIEWBOX} ${VIEWBOX}`} role="img" aria-label={label}>
        <circle cx={center} cy={center} r={radius} fill="none" strokeWidth={stroke} className="stroke-muted" />
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ "--ring-length": circumference, "--ring-offset": offset } as CSSProperties}
          transform={`rotate(-90 ${center} ${center})`}
          className={cn("ledger-ring-arc", toneClassName)}
        />
      </svg>
      {children ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center print:static print:size-full print:border print:border-foreground">
          {children}
        </div>
      ) : null}
    </div>
  );
}
