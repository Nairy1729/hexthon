"use client";

import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Bot, Check, Code2, Lock, Sparkles } from "lucide-react";
import { splitResponse } from "@/lib/ai/extract";
import { LOCKED_CODE_NOTE } from "@/lib/session/locks";

export function CandidateMessage({ prompt }: { prompt: string }) {
  return (
    <div className="flex flex-col items-end gap-1">
      <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground/70">You</span>
      <div className="max-w-[88%] rounded-2xl rounded-tr-xs border border-border/80 bg-surface-2 px-4 py-2.5 text-sm shadow-xs transition-all">
        <p className="whitespace-pre-wrap break-words leading-relaxed text-foreground">{prompt}</p>
      </div>
    </div>
  );
}

export function Caret() {
  return (
    <span
      aria-hidden="true"
      className="ml-1 inline-block h-3.5 w-1.5 translate-y-0.5 animate-[verdict-caret-blink_1s_step-end_infinite] bg-primary rounded-xs"
    />
  );
}

function ClarifyReply({ text }: { text: string }) {
  const lines = text
    .split("\n")
    .map((line) => line.replace(/^\s*(?:[-*]|\d+[.)])\s+/, "").trim())
    .filter(Boolean);
  const questions = lines.filter((line) => line.endsWith("?"));
  const other = lines.filter((line) => !line.endsWith("?"));
  return (
    <div className="flex flex-col gap-2 text-sm leading-relaxed">
      {other.map((line, index) => (
        <p key={index} className="whitespace-pre-wrap break-words">
          {line}
        </p>
      ))}
      {questions.length > 0 ? (
        <ul className="list-disc space-y-1.5 pl-5 text-primary">
          {questions.map((question, index) => (
            <li key={index} className="break-words text-foreground">
              {question}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function AssistantMessage({
  responseText,
  language,
  streaming,
  applied,
  showManualEditsNote,
  tokens,
  onApply,
  codeHidden = false,
  mode = null,
}: {
  responseText: string;
  language: "python" | "javascript";
  streaming: boolean;
  applied: boolean;
  showManualEditsNote: boolean;
  tokens: number | null;
  onApply: (() => void) | null;
  /** The turn predates the injected defect: its code is withheld by the server. */
  codeHidden?: boolean;
  /** Gate mode stored on the turn; a clarify reply renders its questions as a list. */
  mode?: "clarify" | "partial" | "full" | null;
}) {
  if (mode === "clarify" && !streaming) {
    return (
      <div className="flex flex-col gap-2 rounded-xl border border-border/80 bg-card p-3.5 shadow-xs">
        <div className="flex items-center gap-1.5 font-mono text-[11px] text-primary">
          <Bot className="size-3.5" />
          <span>Assistant Guidance</span>
        </div>
        <ClarifyReply text={responseText} />
        {tokens !== null ? (
          <p className="font-mono text-[11px] text-muted-foreground pt-1 border-t border-border/50">
            {tokens.toLocaleString("en-US")} tokens
          </p>
        ) : null}
      </div>
    );
  }
  const parts = splitResponse(responseText, language);
  const hasCode = parts.code !== null && !streaming && !parts.codeInProgress;

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-border/80 bg-card p-3.5 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-mono text-[11px] font-medium text-primary">
          <Sparkles className="size-3.5" />
          <span>Verdict Assistant</span>
        </div>
        {tokens !== null ? (
          <span className="font-mono text-[10px] text-muted-foreground">
            {tokens.toLocaleString("en-US")} tokens
          </span>
        ) : null}
      </div>

      {parts.explanation || streaming ? (
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
          {parts.explanation}
          {streaming && !parts.codeInProgress ? <Caret /> : null}
        </p>
      ) : null}

      {streaming && parts.codeInProgress ? (
        <div className="flex items-center gap-2 rounded-md border border-primary/20 bg-primary/5 px-2.5 py-1.5 font-mono text-xs text-primary">
          <Code2 className="size-3.5 animate-pulse" />
          <span>Generating solution code...</span>
          <Caret />
        </div>
      ) : null}

      {hasCode ? (
        <div className="overflow-hidden rounded-lg border border-border bg-surface-2/40">
          <div className="flex items-center justify-between gap-2 border-b border-border/60 bg-surface-2/70 px-3 py-1.5">
            <span className="flex items-center gap-1.5 font-mono text-xs font-medium text-muted-foreground">
              <Code2 className="size-3.5" />
              Generated {language}
            </span>
            {onApply ? (
              <Button
                type="button"
                size="xs"
                variant={applied ? "secondary" : "default"}
                disabled={applied}
                onClick={onApply}
                className="gap-1 shadow-xs"
              >
                {applied ? <Check className="size-3" /> : null}
                {applied ? "Applied" : "Apply to editor"}
              </Button>
            ) : null}
          </div>
          <Accordion type="single" collapsible defaultValue="code" className="w-full">
            <AccordionItem value="code" className="border-b-0">
              <AccordionTrigger className="px-3 py-1.5 text-xs text-muted-foreground hover:no-underline">
                Toggle Code Preview
              </AccordionTrigger>
              <AccordionContent>
                <pre className="m-2 overflow-x-auto rounded-md border border-border bg-card p-3 font-mono text-xs leading-relaxed">
                  {parts.code}
                </pre>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
      ) : null}

      {codeHidden ? (
        <p className="flex items-center gap-2 rounded-lg border border-border bg-surface-2/50 px-3 py-2 text-xs text-muted-foreground">
          <Lock className="size-3.5 shrink-0" aria-hidden="true" />
          <span>{LOCKED_CODE_NOTE}</span>
        </p>
      ) : null}

      {showManualEditsNote ? (
        <p className="font-mono text-[11px] text-warn-ink">Note: Editor has manual edits</p>
      ) : null}
    </div>
  );
}
