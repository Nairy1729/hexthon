"use client";

import {
  AlertTriangle,
  Award,
  Bot,
  CheckCircle2,
  Copy,
  FileText,
  HelpCircle,
  Loader2,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { useState, useTransition } from "react";
import { getAiBriefing } from "@/app/actions/ai-briefing";
import { saveEvaluatorNote } from "@/app/actions/scorecard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { AiBriefing } from "@/lib/ai/briefing";
import { cn } from "@/lib/utils";

const VERDICT_STYLES: Record<
  AiBriefing["verdict"],
  { label: string; badgeClass: string; borderClass: string }
> = {
  STRONG_HIRE: {
    label: "Strong Hire",
    badgeClass: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
    borderClass: "border-l-emerald-500",
  },
  HIRE: {
    label: "Hire",
    badgeClass: "bg-teal-500/15 text-teal-600 dark:text-teal-400 border-teal-500/30",
    borderClass: "border-l-teal-500",
  },
  LEAN_HIRE: {
    label: "Lean Hire",
    badgeClass: "bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30",
    borderClass: "border-l-sky-500",
  },
  INCONCLUSIVE: {
    label: "Inconclusive",
    badgeClass: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30",
    borderClass: "border-l-amber-500",
  },
  LEAN_NO: {
    label: "Lean No",
    badgeClass: "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30",
    borderClass: "border-l-rose-500",
  },
};

const RATING_STYLES: Record<AiBriefing["promptEngineeringRating"], string> = {
  EXCEPTIONAL: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
  PROFICIENT: "bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/30",
  DEVELOPING: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30",
  INEFFICIENT: "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30",
};

export function AiBriefingCard({ sessionId }: { sessionId: string }) {
  const [briefing, setBriefing] = useState<AiBriefing | null>(null);
  const [pending, startTransition] = useTransition();
  const [copied, setCopied] = useState(false);
  const [appended, setAppended] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const generate = () => {
    setError(null);
    setAppended(false);
    startTransition(async () => {
      const res = await getAiBriefing(sessionId);
      if (res.ok) {
        setBriefing(res.briefing);
      } else {
        setError("Failed to generate AI briefing. Please try again.");
      }
    });
  };

  const copyToClipboard = () => {
    if (!briefing) return;
    const text = [
      `AI EXECUTIVE BRIEFING (Gemini 3.5)`,
      `Verdict: ${briefing.verdict} (${briefing.recommendedLevel})`,
      `Rationale: ${briefing.verdictRationale}`,
      ``,
      `Prompt Engineering: ${briefing.promptEngineeringRating}`,
      `${briefing.promptEngineeringAnalysis}`,
      ``,
      `Debugging & Defect Resolution:`,
      `${briefing.debuggingAndDefectAnalysis}`,
      ``,
      `Key Strengths:`,
      ...briefing.keyStrengths.map((s) => `• ${s}`),
      ``,
      `Risk Areas:`,
      ...briefing.riskAreas.map((r) => `• ${r}`),
      ``,
      `Recommended Follow-up Interview Questions:`,
      ...briefing.interviewFollowUps.map((q, i) => `${i + 1}. ${q}`),
    ].join("\n");

    void navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const appendToNote = async () => {
    if (!briefing) return;
    const noteSnippet = `\n\n--- [AI Executive Briefing - Gemini 3.5] ---\nVerdict: ${briefing.verdict} (${briefing.recommendedLevel})\n${briefing.verdictRationale}\nKey Strengths: ${briefing.keyStrengths.join("; ")}`;
    await saveEvaluatorNote(sessionId, noteSnippet);
    setAppended(true);
    setTimeout(() => setAppended(false), 3000);
  };

  return (
    <section aria-labelledby="ai-briefing-title" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Sparkles className="size-4" />
          </div>
          <div>
            <h2 id="ai-briefing-title" className="text-sm font-semibold tracking-tight text-foreground">
              AI Executive Briefing
            </h2>
            <p className="text-xs text-muted-foreground">
              Gemini 3.5 synthesis of candidate prompt engineering, debugging velocity, and hiring recommendation
            </p>
          </div>
        </div>
        {!briefing ? (
          <Button
            type="button"
            size="sm"
            onClick={generate}
            disabled={pending}
            className="gap-1.5 gradient-accent font-medium text-primary-foreground shadow-xs transition-all hover:opacity-95"
          >
            {pending ? <Loader2 className="size-3.5 animate-spin" /> : <Bot className="size-3.5" />}
            {pending ? "Synthesizing with Gemini..." : "Generate AI Briefing"}
          </Button>
        ) : (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={copyToClipboard}
              className="h-8 gap-1 text-xs"
            >
              <Copy className="size-3" />
              {copied ? "Copied!" : "Copy briefing"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={appendToNote}
              disabled={appended}
              className="h-8 gap-1 text-xs"
            >
              <FileText className="size-3" />
              {appended ? "Appended!" : "Append to note"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={generate}
              disabled={pending}
              className="size-8 p-0"
              title="Re-generate briefing"
            >
              <RefreshCw className={cn("size-3.5", pending && "animate-spin")} />
            </Button>
          </div>
        )}
      </div>

      {error ? (
        <p className="rounded-lg border border-fail/40 bg-fail/10 p-3 text-xs text-fail">{error}</p>
      ) : null}

      {briefing ? (
        <div className="glass-card glow-card flex flex-col gap-4 rounded-xl border border-border/80 p-4.5 shadow-md backdrop-blur-xs">
          {/* Verdict Banner */}
          <div
            className={cn(
              "flex flex-wrap items-center justify-between gap-3 rounded-lg border-l-4 bg-muted/30 p-3.5 shadow-xs",
              VERDICT_STYLES[briefing.verdict].borderClass,
            )}
          >
            <div className="flex items-center gap-3">
              <Badge
                variant="outline"
                className={cn("px-2.5 py-0.5 font-mono text-xs font-bold uppercase", VERDICT_STYLES[briefing.verdict].badgeClass)}
              >
                {VERDICT_STYLES[briefing.verdict].label}
              </Badge>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Award className="size-3.5 text-primary" />
                <span>{briefing.recommendedLevel}</span>
              </div>
            </div>
            <span className="font-mono text-[11px] text-muted-foreground">
              Powered by Google Gemini 3.5 Flash Lite
            </span>
          </div>

          <p className="text-sm leading-relaxed text-foreground/90 font-medium">
            {briefing.verdictRationale}
          </p>

          {/* Analysis Cards */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-2 rounded-lg border border-border/70 bg-card/40 p-3.5 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Prompt Engineering
                </span>
                <Badge
                  variant="outline"
                  className={cn("px-1.5 py-0 text-[10px] font-mono", RATING_STYLES[briefing.promptEngineeringRating])}
                >
                  {briefing.promptEngineeringRating}
                </Badge>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {briefing.promptEngineeringAnalysis}
              </p>
            </div>

            <div className="flex flex-col gap-2 rounded-lg border border-border/70 bg-card/40 p-3.5 shadow-2xs">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Debugging & Defect Velocity
              </span>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {briefing.debuggingAndDefectAnalysis}
              </p>
            </div>
          </div>

          {/* Strengths & Watchouts */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5 rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="size-3.5" />
                Key Demonstrated Strengths
              </span>
              <ul className="flex flex-col gap-1">
                {briefing.keyStrengths.map((str, i) => (
                  <li key={i} className="text-xs text-muted-foreground pl-2 border-l border-emerald-500/30">
                    {str}
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-col gap-1.5 rounded-lg border border-amber-500/20 bg-amber-500/5 p-3">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
                <AlertTriangle className="size-3.5" />
                Risk Areas / Probe in Onsite
              </span>
              <ul className="flex flex-col gap-1">
                {briefing.riskAreas.map((risk, i) => (
                  <li key={i} className="text-xs text-muted-foreground pl-2 border-l border-amber-500/30">
                    {risk}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Targeted Interview Questions */}
          <div className="flex flex-col gap-2 rounded-lg border border-border/70 bg-muted/20 p-3.5">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <HelpCircle className="size-3.5 text-primary" />
              Tailored Technical Interview Questions for Onsite
            </span>
            <ol className="flex flex-col gap-2">
              {briefing.interviewFollowUps.map((q, i) => (
                <li key={i} className="flex gap-2 text-xs leading-relaxed text-muted-foreground">
                  <span className="font-mono font-bold text-foreground">{i + 1}.</span>
                  <span>{q}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      ) : null}
    </section>
  );
}
