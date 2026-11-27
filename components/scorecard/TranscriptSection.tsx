"use client";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { AssistantMessage, CandidateMessage } from "@/components/workspace/AssistantMessage";
import type { TranscriptTurn } from "@/lib/scoring/view";

/** Evaluator only: every prompt and the assistant's reply, collapsed by default. */
export function TranscriptSection({
  turns,
  language,
}: {
  turns: TranscriptTurn[];
  language: "python" | "javascript";
}) {
  return (
    <Accordion type="single" collapsible className="border border-border">
      <AccordionItem value="transcript" className="border-b-0">
        <AccordionTrigger className="px-3">
          Full transcript
          <span className="ml-2 font-mono text-xs font-normal text-muted-foreground">
            {turns.length} {turns.length === 1 ? "turn" : "turns"}
          </span>
        </AccordionTrigger>
        <AccordionContent className="px-3">
          {turns.length === 0 ? (
            <p className="text-sm text-muted-foreground">No prompts were sent in this session.</p>
          ) : (
            <div className="flex flex-col gap-4">
              {turns.map((turn) => (
                <div key={turn.id} className="flex flex-col gap-3">
                  <p className="font-mono text-xs text-muted-foreground">
                    Prompt {turn.turnIndex + 1} · {turn.phase} · {turn.tokens} tok
                  </p>
                  <CandidateMessage prompt={turn.prompt} />
                  <AssistantMessage
                    responseText={turn.responseText}
                    language={language}
                    streaming={false}
                    applied={false}
                    showManualEditsNote={false}
                    tokens={turn.tokens}
                    onApply={null}
                  />
                </div>
              ))}
            </div>
          )}
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}