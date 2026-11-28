"use client";

import { useMemo } from "react";
import type { ScoreComponent } from "@/lib/db/schema";
import { cn } from "@/lib/utils";

type Props = {
  components: ScoreComponent[];
  size?: number;
  className?: string;
};

export function CandidateRadar({ components, size = 180, className }: Props) {
  const center = size / 2;
  const radius = size * 0.38;

  // 4 axes: Top, Right, Bottom, Left
  // 0: Prompt Quality (Top: angle -PI/2)
  // 1: Prompt Improvement (Right: angle 0)
  // 2: Debug Cases (Bottom: angle PI/2)
  // 3: Test Cases (Left: angle PI)
  const axes = useMemo(() => {
    const findRatio = (key: string) => {
      const comp = components.find((c) => c.key === key);
      if (!comp || comp.max === 0) return 0;
      return Math.max(0, Math.min(1, comp.score / comp.max));
    };

    return [
      { key: "prompt_quality", label: "Quality", ratio: findRatio("prompt_quality"), angle: -Math.PI / 2 },
      { key: "prompt_improvement", label: "Improvement", ratio: findRatio("prompt_improvement"), angle: 0 },
      { key: "debug_test_cases", label: "Debugging", ratio: findRatio("debug_test_cases"), angle: Math.PI / 2 },
      { key: "test_cases", label: "Tests", ratio: findRatio("test_cases"), angle: Math.PI },
    ];
  }, [components]);

  const rings = [0.25, 0.5, 0.75, 1.0];

  const candidatePoints = useMemo(() => {
    return axes
      .map((axis) => {
        const r = axis.ratio * radius;
        const x = center + r * Math.cos(axis.angle);
        const y = center + r * Math.sin(axis.angle);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  }, [axes, center, radius]);

  return (
    <div className={cn("relative flex flex-col items-center justify-center p-2", className)}>
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="overflow-visible"
        role="img"
        aria-label="Skill Radar Chart"
      >
        {/* Concentric grid lines */}
        {rings.map((ring) => {
          const r = ring * radius;
          const points = [
            `${center},${center - r}`,
            `${center + r},${center}`,
            `${center},${center + r}`,
            `${center - r},${center}`,
          ].join(" ");
          return (
            <polygon
              key={ring}
              points={points}
              fill="none"
              stroke="currentColor"
              className={cn("stroke-border", ring === 1.0 ? "stroke-border" : "stroke-border/40")}
              strokeWidth={ring === 1.0 ? 1.5 : 1}
              strokeDasharray={ring < 1.0 ? "2 2" : undefined}
            />
          );
        })}

        {/* Axis spines */}
        {axes.map((axis) => {
          const x2 = center + radius * Math.cos(axis.angle);
          const y2 = center + radius * Math.sin(axis.angle);
          return (
            <line
              key={axis.key}
              x1={center}
              y1={center}
              x2={x2}
              y2={y2}
              stroke="currentColor"
              className="stroke-border/60"
              strokeWidth={1}
            />
          );
        })}

        {/* Candidate polygon area */}
        <polygon
          points={candidatePoints}
          fill="currentColor"
          stroke="currentColor"
          className="fill-primary/20 stroke-primary stroke-[1.5px]"
        />

        {/* Candidate points */}
        {axes.map((axis) => {
          const r = axis.ratio * radius;
          const x = center + r * Math.cos(axis.angle);
          const y = center + r * Math.sin(axis.angle);
          return (
            <circle
              key={axis.key}
              cx={x}
              cy={y}
              r={3}
              fill="currentColor"
              className="fill-primary stroke-card stroke-[1.5px]"
            />
          );
        })}

        {/* Axis Labels */}
        {axes.map((axis) => {
          const labelDist = radius + 14;
          const lx = center + labelDist * Math.cos(axis.angle);
          const ly = center + labelDist * Math.sin(axis.angle);
          return (
            <text
              key={axis.key}
              x={lx}
              y={ly}
              textAnchor="middle"
              dominantBaseline="central"
              className="fill-muted-foreground font-mono text-[10px]"
            >
              {axis.label}
            </text>
          );
        })}
      </svg>
    </div>
  );
}
