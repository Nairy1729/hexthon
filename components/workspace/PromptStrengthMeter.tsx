"use client";

import { useMemo } from "react";
import { Check, ShieldAlert, Sparkles } from "lucide-react";
import { motion } from "motion/react";
import { SHARED_EDGE_TERMS } from "@/lib/scoring/heuristics";
import { cn } from "@/lib/utils";

type Props = {
  text: string;
  tokens: number | null;
  className?: string;
};

export function PromptStrengthMeter({ text, tokens, className }: Props) {
  const analysis = useMemo(() => {
    const trimmed = text.trim();
    if (!trimmed) {
      return {
        hasSpecs: false,
        edgeCount: 0,
        hasExample: false,
        isConcise: false,
        score: 0,
        level: "empty" as const,
        advice: "Mention function signature, return type, and edge cases.",
      };
    }

    const lower = trimmed.toLowerCase();

    // 1. Specificity check: mentions function, returns, def, class, type, signature
    const hasSpecs =
      /\b(def\b|function\b|class\b|return\b|returns\b|takes\b|signature\b|argument|args|dict|list|array|int|str|float|tuple|promise)\b/i.test(
        lower,
      ) || /`[a-zA-Z0-9_]+`/.test(trimmed);

    // 2. Constraints check: matches shared edge terms
    let edgeCount = 0;
    for (const term of SHARED_EDGE_TERMS) {
      if (lower.includes(term)) edgeCount++;
    }

    // 3. Examples check: looks for examples, test citations, ->, =>, :, or input/output
    const hasExample =
      /\b(example|test|e\.g\.|input|output|such as|for instance)\b/i.test(lower) ||
      /->|=>|\bexpected\b/i.test(lower) ||
      /\btest_[a-zA-Z0-9_]+/i.test(lower);

    // 4. Conciseness check: 40-400 tokens (or ~120-1500 chars)
    const tok = tokens ?? Math.round(trimmed.length / 4);
    const isConcise = tok >= 35 && tok <= 450;

    let score = 0;
    if (hasSpecs) score++;
    if (edgeCount >= 1) score++;
    if (edgeCount >= 3) score += 0.5;
    if (hasExample) score++;
    if (isConcise) score++;

    let level: "weak" | "fair" | "strong" = "weak";
    let advice = "Add edge cases (e.g. empty, bounds, invalid inputs)";

    if (score >= 3.5) {
      level = "strong";
      advice = "Strong prompt · High score potential";
    } else if (score >= 2) {
      level = "fair";
      advice = !hasExample
        ? "Add a quick input-output example or test citation"
        : edgeCount < 2
          ? "Specify edge cases (e.g. empty, duplicate, limits)"
          : "Refine signature or types";
    }

    return {
      hasSpecs,
      edgeCount,
      hasExample,
      isConcise,
      score: Math.min(4, Math.floor(score)),
      level,
      advice,
    };
  }, [text, tokens]);

  if (!text.trim()) return null;

  return (
    <div className={cn("flex flex-col gap-1.5 rounded-sm border border-border bg-surface-2/60 px-2.5 py-1.5 text-xs", className)}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-mono text-[11px]">
          {analysis.level === "strong" ? (
            <Sparkles className="h-3.5 w-3.5 text-pass" />
          ) : (
            <ShieldAlert className="h-3.5 w-3.5 text-warn" />
          )}
          <span
            className={cn(
              "font-medium",
              analysis.level === "strong" && "text-pass",
              analysis.level === "fair" && "text-warn",
              analysis.level === "weak" && "text-muted-foreground",
            )}
          >
            Prompt quality: {analysis.level.toUpperCase()}
          </span>
        </div>
        <span className="font-mono text-[11px] text-muted-foreground">{analysis.advice}</span>
      </div>

      <div className="grid grid-cols-4 gap-1">
        <MetricPill label="Specs & types" active={analysis.hasSpecs} />
        <MetricPill
          label={analysis.edgeCount > 0 ? `${analysis.edgeCount} edge term${analysis.edgeCount > 1 ? "s" : ""}` : "Edge cases"}
          active={analysis.edgeCount > 0}
        />
        <MetricPill label="Example / I/O" active={analysis.hasExample} />
        <MetricPill label="Conciseness" active={analysis.isConcise} />
      </div>
    </div>
  );
}

function MetricPill({ label, active }: { label: string; active: boolean }) {
  return (
    <div
      className={cn(
        "flex items-center justify-center gap-1 rounded-sm border px-1.5 py-0.5 font-mono text-[10px] transition-colors",
        active
          ? "border-pass/30 bg-pass/10 text-pass"
          : "border-border bg-background/50 text-muted-foreground opacity-60",
      )}
    >
      {active && <Check className="h-2.5 w-2.5" />}
      <span className="truncate">{label}</span>
    </div>
  );
}
