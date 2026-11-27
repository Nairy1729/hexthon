"use client";

import { AlertCircle, Check, Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
import { saveEvaluatorNote } from "@/app/actions/scorecard";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const MAX_NOTE_CHARS = 4000;

/** Evaluator only: a free-text note stored on the scorecard. */
export function EvaluatorNote({ sessionId, initial }: { sessionId: string; initial: string | null }) {
  const [value, setValue] = useState(initial ?? "");
  const [saved, setSaved] = useState(initial ?? "");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);

  const dirty = value.trim() !== saved.trim();

  const save = () => {
    setError(null);
    setJustSaved(false);
    startTransition(async () => {
      const result = await saveEvaluatorNote(sessionId, value);
      if (result.ok) {
        setSaved(value);
        setJustSaved(true);
        return;
      }
      setError(
        result.error === "forbidden"
          ? "Only an evaluator or admin can save a note."
          : result.error === "no_scorecard"
            ? "This session has no scorecard to attach a note to."
            : `The note is over ${MAX_NOTE_CHARS} characters or invalid.`,
      );
    });
  };

  return (
    <section aria-labelledby="evaluator-note" className="flex flex-col gap-2">
      <Label htmlFor="evaluator-note-text" id="evaluator-note" className="text-sm font-medium">
        Evaluator note
      </Label>
      <Textarea
        id="evaluator-note-text"
        value={value}
        rows={4}
        maxLength={MAX_NOTE_CHARS}
        placeholder="What stood out in this session? Visible to evaluators only."
        onChange={(event) => {
          setValue(event.target.value);
          setJustSaved(false);
        }}
      />
      <div className="flex items-center gap-3">
        <Button type="button" size="sm" onClick={save} disabled={pending || !dirty}>
          {pending ? <Loader2 className="animate-spin" /> : null}
          Save note
        </Button>
        <span className="font-mono text-xs text-muted-foreground">
          {value.length} / {MAX_NOTE_CHARS}
        </span>
        {justSaved && !dirty ? (
          <span className="flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400" role="status">
            <Check className="size-3" aria-hidden="true" />
            Saved
          </span>
        ) : null}
      </div>
      {error ? (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertTitle>Note not saved</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
    </section>
  );
}