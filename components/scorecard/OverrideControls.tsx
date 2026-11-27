"use client";

import { Loader2, Pencil, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { clearComponentOverride, overrideComponent } from "@/app/actions/overrides";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import type { ScoreComponentKey, ScoreOverride } from "@/lib/db/schema";
import { OVERRIDE_REASON_MAX, OVERRIDE_REASON_MIN } from "@/lib/scoring/overrides";
import { COMPONENT_LABELS } from "@/lib/scoring/types";

/** Override and Clear for one component. Evaluator and admin only; the server checks the persona again. */
export function OverrideControls({
  sessionId,
  component,
  computed,
  max,
  override,
}: {
  sessionId: string;
  component: ScoreComponentKey;
  computed: number;
  max: number;
  override: ScoreOverride | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(String(override?.value ?? computed));
  const [reason, setReason] = useState(override?.reason ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);

  const label = COMPONENT_LABELS[component];
  const numeric = Number(value);
  const valueError =
    value.trim() === "" || !Number.isInteger(numeric) || numeric < 0 || numeric > max
      ? `Enter a whole number from 0 to ${max}`
      : null;
  const reasonLength = reason.trim().length;
  const reasonError = reasonLength < OVERRIDE_REASON_MIN ? `The reason needs ${OVERRIDE_REASON_MIN - reasonLength} more characters (${reasonLength} of ${OVERRIDE_REASON_MIN})` : null;

  async function save() {
    if (valueError || reasonError) return;
    setSaving(true);
    setError(null);
    try {
      const result = await overrideComponent({ sessionId, component, value: numeric, reason: reason.trim() });
      if (result.ok) {
        toast.success(`${label} overridden to ${numeric} of ${max}. Total is now ${result.totalOverridden}.`);
        setOpen(false);
        router.refresh();
      } else if (result.error === "rejected") {
        setError(result.message);
      } else if (result.error === "forbidden") {
        setError("Only evaluators and admins can override a score.");
      } else if (result.error === "no_scorecard") {
        setError("This session has no completed scorecard to override.");
      } else {
        setError("The override request was malformed. Reload the page and try again.");
      }
    } catch {
      setError("The override did not reach the server. Check the connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  async function clear() {
    setClearing(true);
    try {
      const result = await clearComponentOverride(sessionId, component);
      if (result.ok) {
        toast.success(`${label} is back to the computed ${computed} of ${max}.`);
        setConfirmClear(false);
        router.refresh();
      } else {
        toast.error(result.error === "forbidden" ? "Only evaluators and admins can clear an override." : "The override could not be cleared. Reload the page.");
      }
    } catch {
      toast.error("Clearing the override did not reach the server. Try again.");
    } finally {
      setClearing(false);
    }
  }

  return (
    <div className="flex items-center gap-2 py-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button type="button" size="xs" variant="outline">
            <Pencil />
            {override ? "Edit override" : "Override"}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-80">
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <div>
              <p className="text-sm font-medium">Override {label}</p>
              <p className="text-xs text-muted-foreground">
                Computed score {computed} of {max}. The computed breakdown and its evidence stay as they are.
              </p>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`override-value-${component}`}>New score (0 to {max})</Label>
              <Input
                id={`override-value-${component}`}
                type="number"
                min={0}
                max={max}
                inputMode="numeric"
                className="font-mono"
                value={value}
                onChange={(event) => setValue(event.target.value)}
                aria-invalid={valueError !== null}
              />
              {valueError ? <p role="alert" className="text-xs text-red-600 dark:text-red-400">{valueError}</p> : null}
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`override-reason-${component}`}>Reason (required)</Label>
              <Textarea
                id={`override-reason-${component}`}
                rows={3}
                maxLength={OVERRIDE_REASON_MAX}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="What the score missed, in at least 10 characters"
              />
              <p className={`font-mono text-xs ${reasonError ? "text-muted-foreground" : "text-emerald-600 dark:text-emerald-400"}`}>
                {reasonLength} / {OVERRIDE_REASON_MAX}
              </p>
            </div>
            {error ? <p role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</p> : null}
            <div className="flex justify-end gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={saving || valueError !== null || reasonError !== null}>
                {saving ? <Loader2 className="animate-spin" /> : null}
                {saving ? "Saving" : "Save override"}
              </Button>
            </div>
          </form>
        </PopoverContent>
      </Popover>
      {override ? (
        <Button type="button" size="xs" variant="ghost" onClick={() => setConfirmClear(true)}>
          <Undo2 />
          Clear
        </Button>
      ) : null}

      <AlertDialog open={confirmClear} onOpenChange={setConfirmClear}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clear the {label} override?</AlertDialogTitle>
            <AlertDialogDescription>
              The score goes back to the computed {computed} of {max}. The reason you gave is discarded.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep override</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                void clear();
              }}
              disabled={clearing}
            >
              {clearing ? <Loader2 className="animate-spin" /> : null}
              Clear override
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
