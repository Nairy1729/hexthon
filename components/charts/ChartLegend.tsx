"use client";

import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { MarkerShape } from "./scale";
import { Swatch } from "./Swatch";

export type LegendItem = {
  key: string;
  label: string;
  color: string;
  shape?: MarkerShape;
  variant?: "solid" | "hatched" | "outline";
};

export function useHiddenSeries() {
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());
  const toggle = useCallback((key: string) => {
    setHidden((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);
  return { hidden, toggle };
}

/** Interactive legend: each entry is a toggle button that shows or hides its series. */
export function ChartLegend({
  items,
  hidden,
  onToggle,
}: {
  items: LegendItem[];
  hidden: ReadonlySet<string>;
  onToggle: (key: string) => void;
}) {
  return (
    <ul className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5" aria-label="Series">
      {items.map((item) => {
        const off = hidden.has(item.key);
        return (
          <li key={item.key} className="min-w-0">
            <Button
              type="button"
              variant="ghost"
              size="xs"
              aria-pressed={!off}
              onClick={() => onToggle(item.key)}
              className={cn("max-w-full font-mono text-[13px] font-normal", off && "text-muted-foreground line-through")}
              title={off ? `Show ${item.label}` : `Hide ${item.label}`}
            >
              <span className={cn("flex", off && "opacity-40")}>
                <Swatch color={item.color} shape={item.shape} variant={item.variant} />
              </span>
              <span className="truncate">{item.label}</span>
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
