"use client";

import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Lock } from "lucide-react";
import { splitResponse } from "@/lib/ai/extract";
import { LOCKED_CODE_NOTE } from "@/lib/session/locks";

export function CandidateMessage({ prompt }: { prompt: string }) {
  return (
    <div className="flex justify-end">
      <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-lg border border-border bg-muted px-3 py-2 text-sm">
        {prompt}
      </p>
    </div>
  );
}

export function Caret() {
  return (
    <span
      aria-hidden="true"
      className="ml-0.5 inline-block h-3.5 w-1.5 translate-y-0.5 animate-[verdict-caret-blink_1s_step-end_infinite] bg-foreground"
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
    <div className="flex flex-col gap-2 text-sm">
      {other.map((line, index) => (
        <p key={index} className="whitespace-pre-wrap break-words">
          {line}
        </p>
      ))}
      {questions.length > 0 ? (
        <ul className="list-disc space-y-1 pl-5">
          {questions.map((question, index) => (
            <li key={index} className="break-words">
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
      <div className="flex flex-col gap-2">
        <ClarifyReply text={responseText} />
        {tokens !== null ? (
          <p className="font-mono text-xs text-muted-foreground">
            {tokens.toLocaleString("en-US")} tokens
          </p>
        ) : null}
      </div>
    );
  }
  const parts = splitResponse(responseText, language);
  const hasCode = parts.code !== null && !streaming && !parts.codeInProgress;

  return (
    <div className="flex flex-col gap-2">
      {parts.explanation || streaming ? (
        <p className="whitespace-pre-wrap break-words text-sm">
          {parts.explanation}
          {streaming && !parts.codeInProgress ? <Caret /> : null}
        </p>
      ) : null}
      {streaming && parts.codeInProgress ? (
        <p className="font-mono text-xs text-muted-foreground">
          Writing code
          <Caret />
        </p>
      ) : null}
      {hasCode ? (
        <div className="rounded-md border border-border">
          <div className="flex items-center justify-between gap-2 pr-2">
            <Accordion type="single" collapsible className="min-w-0 flex-1">
              <AccordionItem value="code" className="border-b-0">
                <AccordionTrigger className="px-2 py-1.5 text-xs">
                  Code
                </AccordionTrigger>
                <AccordionContent>
                  <pre className="mx-2 mb-1 overflow-x-auto rounded-md border border-border bg-muted p-2 font-mono text-xs leading-relaxed">
                    {parts.code}
                  </pre>
                </AccordionContent>
              </AccordionItem>
            </Accordion>
            {onApply ? (
              <Button
                type="button"
                size="xs"
                variant="outline"
                disabled={applied}
                onClick={onApply}
              >
                {applied ? "Applied" : "Apply to editor"}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      {codeHidden ? (
        <p className="flex items-center gap-1.5 rounded-md border border-border px-2 py-1.5 text-xs text-muted-foreground">
          <Lock className="size-3.5" aria-hidden="true" />
          {LOCKED_CODE_NOTE}
        </p>
      ) : null}
      {showManualEditsNote ? (
        <p className="text-xs text-muted-foreground">Editor has manual edits</p>
      ) : null}
      {tokens !== null ? (
        <p className="font-mono text-xs text-muted-foreground">
          {tokens.toLocaleString("en-US")} tokens
        </p>
      ) : null}
    </div>
  );
}
