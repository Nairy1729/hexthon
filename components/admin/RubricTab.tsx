"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { RotateCcw, Save } from "lucide-react";
import Link from "next/link";
import { useForm, useWatch } from "react-hook-form";
import { saveRubricAction } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DEFAULT_RUBRIC, rubricSchema } from "@/lib/admin/schemas";
import type { RubricWeights } from "@/lib/db/schema";
import { cn } from "@/lib/utils";
import type { TabProps } from "./editor-types";
import { FieldError } from "./FieldError";
import { useTabForm } from "./useTabForm";

const COMPONENTS: ReadonlyArray<{
  key: keyof RubricWeights;
  label: string;
  explanation: string;
  anchor: string;
  anchorLabel: string;
}> = [
  {
    key: "promptQuality",
    label: "Prompt Quality",
    explanation: "Graded on the prompts the candidate wrote: 20 heuristic points and 20 rubric points.",
    anchor: "prompt-quality-40",
    anchorLabel: "Prompt Quality (40)",
  },
  {
    key: "promptImprovement",
    label: "Prompt Improvement",
    explanation: "Whether later prompts got better. A first prompt that passes every test scores full marks.",
    anchor: "prompt-improvement-10",
    anchorLabel: "Prompt Improvement (10)",
  },
  {
    key: "testCases",
    label: "Test Cases",
    explanation: "Weighted share of tests passed by the best run before the defect was injected.",
    anchor: "test-cases-30",
    anchorLabel: "Test Cases (30)",
  },
  {
    key: "debugTestCases",
    label: "Debug Test Cases",
    explanation: "Weighted share of tests passed in the debug window, after injection.",
    anchor: "debug-test-cases-20",
    anchorLabel: "Debug Test Cases (20)",
  },
];

export function RubricTab(props: TabProps) {
  const { challenge, challengeId } = props;
  const initial = challenge?.rubricWeights ?? DEFAULT_RUBRIC;
  const form = useForm<RubricWeights>({
    resolver: zodResolver(rubricSchema),
    defaultValues: initial,
  });
  const { register, control, formState, setValue } = form;
  const submit = useTabForm(form, props, (values) => saveRubricAction(challengeId ?? "", values));
  const values = useWatch({ control });
  const numbers = COMPONENTS.map((item) => {
    const raw = values[item.key];
    return typeof raw === "number" && Number.isFinite(raw) ? raw : 0;
  });
  const sum = numbers.reduce((total, value) => total + value, 0);
  const valid = sum === 100;
  const isDefault = COMPONENTS.every((item, index) => numbers[index] === DEFAULT_RUBRIC[item.key]);

  return (
    <form className="flex max-w-2xl flex-col gap-4" onSubmit={(event) => { event.preventDefault(); void submit(); }} noValidate>
      <p className="text-xs text-muted-foreground">
        Weights scale each component from its default maximum (40, 10, 30, 20). Scorecards store the scaled values and the raw ones.{" "}
        <Link href="/docs/scoring#weights" className="text-indigo-600 underline underline-offset-2 dark:text-indigo-400">
          How weights apply
        </Link>
      </p>
      <div className="flex flex-col divide-y divide-border rounded-lg border border-border">
        {COMPONENTS.map((item) => (
          <div key={item.key} className="grid gap-2 p-3 md:grid-cols-[1fr_6rem]">
            <div className="min-w-0">
              <Label htmlFor={`weight-${item.key}`}>{item.label}</Label>
              <p className="mt-1 text-xs text-muted-foreground">
                {item.explanation}{" "}
                <Link
                  href={`/docs/scoring#${item.anchor}`}
                  className="font-mono text-indigo-600 underline underline-offset-2 dark:text-indigo-400"
                >
                  {item.anchorLabel}
                </Link>
              </p>
            </div>
            <div className="flex flex-col gap-1">
              <Input
                id={`weight-${item.key}`}
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                className="font-mono"
                {...register(item.key, { valueAsNumber: true })}
              />
              <FieldError message={formState.errors[item.key]?.message} />
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <p
          role="status"
          className={cn(
            "font-mono text-sm font-medium",
            valid ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400",
          )}
        >
          Sum {sum} / 100
        </p>
        {!valid ? (
          <p className="text-xs text-muted-foreground">
            {sum > 100 ? `Remove ${sum - 100}` : `Add ${100 - sum}`} to save.
          </p>
        ) : null}
        <div className="ml-auto flex gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isDefault}
            onClick={() => {
              for (const item of COMPONENTS) setValue(item.key, DEFAULT_RUBRIC[item.key], { shouldDirty: true });
            }}
          >
            <RotateCcw />
            Reset to 40 / 10 / 30 / 20
          </Button>
          <Button type="submit" size="sm" disabled={!valid || !formState.isDirty}>
            <Save />
            Save weights
          </Button>
        </div>
      </div>
      <FieldError message={formState.errors.root?.message} />
    </form>
  );
}
