"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { AlertTriangle, ChevronDown, ChevronRight, Loader2, Play, Plus, Trash2, Wand2 } from "lucide-react";
import { useState } from "react";
import { Controller, useFieldArray, useForm, useWatch, type Control, type UseFormReturn } from "react-hook-form";
import { previewTemplateAction, saveBugTemplatesAction } from "@/app/actions/admin";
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
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { DiffViewer } from "@/components/workspace/DiffViewer";
import { previewVerdict, type PreviewTone } from "@/lib/admin/preview";
import { bugTemplatesSchema, LANGUAGES, type AdminLanguage } from "@/lib/admin/schemas";
import type { PreviewResult } from "@/lib/admin/verify";
import { cn } from "@/lib/utils";
import type { TabProps } from "./editor-types";
import { FieldError } from "./FieldError";
import { INNER_TABS_LIST, INNER_TABS_TRIGGER } from "./inner-tabs";
import { panelIds, tabScope, triggerIds } from "./tab-ids";
import { TagInput } from "./TagInput";
import { TestMultiSelect } from "./TestMultiSelect";
import { useTabForm } from "./useTabForm";
import type { z } from "zod";

type FormValues = z.infer<typeof bugTemplatesSchema>;
type TemplateValues = FormValues["templates"][number];
type TransformType = TemplateValues["transform"]["type"];

const TRANSFORM_LABELS: Record<TransformType, string> = {
  regex_replace: "Regex replace",
  line_delete: "Delete a line",
  constant_shift: "Shift a constant",
};

function defaultTransform(type: TransformType): TemplateValues["transform"] {
  switch (type) {
    case "regex_replace":
      return { type, pattern: "", flags: "", replacement: "", occurrence: 1 };
    case "line_delete":
      return { type, pattern: "", occurrence: 1 };
    case "constant_shift":
      return { type, pattern: "(\\d+)", delta: 1, occurrence: 1 };
  }
}

function blankTemplate(language: AdminLanguage): TemplateValues {
  return {
    language,
    key: "",
    title: "",
    description: "",
    transform: defaultTransform("regex_replace"),
    targetTestNames: [],
    localizationKeywords: [],
  };
}

function genericFlip(language: AdminLanguage): TemplateValues {
  return {
    language,
    key: "generic_comparison_flip",
    title: "Flip a <= comparison",
    description: "Replaces the first <= operator with <.",
    transform: { type: "regex_replace", pattern: "<=", flags: "", replacement: "<", occurrence: 1 },
    targetTestNames: [],
    localizationKeywords: ["comparison", "boundary", "<="],
  };
}

const TONE_CLASS: Record<PreviewTone, string> = {
  acceptable: "border-pass/40 text-pass",
  skipped: "border-warn/40 text-warn-ink",
  last_resort: "border-warn/40 text-warn-ink",
};

function VerdictChip({ applied, failed, total }: { applied: boolean; failed: number; total: number }) {
  const verdict = previewVerdict({ applied, failed, total });
  return (
    <Badge variant="outline" className={cn("font-mono", TONE_CLASS[verdict.tone])}>
      {verdict.label}
    </Badge>
  );
}

function PreviewPanel({ result, language }: { result: PreviewResult; language: AdminLanguage }) {
  if (!result.ok) {
    return (
      <Alert variant="destructive">
        <AlertTriangle />
        <AlertTitle>Preview did not run</AlertTitle>
        <AlertDescription>{result.message}</AlertDescription>
      </Alert>
    );
  }
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline" className={cn(result.applied ? "border-pass/40 text-pass" : "border-fail/40 text-fail")}>
          {result.applied ? "Applied" : "Not applied"}
        </Badge>
        <VerdictChip applied={result.applied} failed={result.failedCount} total={result.total} />
      </div>
      {result.applied ? (
        <>
          <div>
            <p className="mb-1 text-xs text-muted-foreground">
              Failing tests ({result.failedCount} of {result.total})
            </p>
            {result.failedNames.length === 0 ? (
              <p className="text-xs text-muted-foreground">0 tests fail.</p>
            ) : (
              <ul className="flex flex-wrap gap-1">
                {result.failedNames.map((name) => (
                  <li key={name}>
                    <Badge variant="secondary" className="font-mono">
                      {name}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <p className="mb-1 text-xs text-muted-foreground">Diff against the saved reference</p>
            <div className="h-60 overflow-hidden rounded-md border border-border">
              <DiffViewer original={result.original} modified={result.mutated} language={language} sideBySide={false} />
            </div>
          </div>
        </>
      ) : (
        <p className="text-xs text-muted-foreground">
          The pattern matched nothing in the {language} reference, or the replacement left it unchanged. The injector skips this template.
        </p>
      )}
    </div>
  );
}

function FieldRow({ label, htmlFor, error, children, className }: { label: string; htmlFor: string; error?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      <FieldError message={error} />
    </div>
  );
}

function TemplateRow({
  index,
  form,
  control,
  open,
  onToggle,
  onDelete,
  onPreview,
  previewDisabledReason,
  previewing,
  testNames,
  storedFailed,
  totalTests,
  preview,
}: {
  index: number;
  form: UseFormReturn<FormValues>;
  control: Control<FormValues>;
  open: boolean;
  onToggle: () => void;
  onDelete: () => void;
  onPreview: () => void;
  previewDisabledReason: string | null;
  previewing: boolean;
  testNames: string[];
  storedFailed: number | null;
  totalTests: number;
  preview: PreviewResult | undefined;
}) {
  const { register, formState } = form;
  const row = useWatch({ control, name: `templates.${index}` });
  const errors = formState.errors.templates?.[index];
  const type = row?.transform?.type ?? "regex_replace";
  const tfPath = (key: string) => `templates.${index}.transform.${key}` as `templates.${number}.transform.pattern`;
  const tfErrors = errors?.transform as Record<string, { message?: string }> | undefined;

  return (
    <li className="rounded-lg border border-border">
      <div className="flex items-center gap-2 px-2 py-1.5">
        <Button type="button" size="icon-xs" variant="ghost" aria-label={open ? "Collapse template" : "Expand template"} aria-expanded={open} onClick={onToggle}>
          {open ? <ChevronDown /> : <ChevronRight />}
        </Button>
        <span className="font-mono text-xs">{row?.key || "new_template"}</span>
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{row?.title}</span>
        {storedFailed !== null ? (
          <VerdictChip applied failed={storedFailed} total={totalTests} />
        ) : (
          <Badge variant="outline" className="text-muted-foreground">
            Not previewed
          </Badge>
        )}
        <Button type="button" size="xs" variant="outline" disabled={previewing || previewDisabledReason !== null} title={previewDisabledReason ?? undefined} onClick={onPreview}>
          {previewing ? <Loader2 className="animate-spin" /> : <Play />}
          Preview
        </Button>
        <Button type="button" size="icon-xs" variant="ghost" aria-label={`Delete template ${row?.key || index + 1}`} onClick={onDelete}>
          <Trash2 />
        </Button>
      </div>
      {open ? (
        <div className="flex flex-col gap-3 border-t border-border p-3">
          <div className="grid gap-3 md:grid-cols-2">
            <FieldRow label="Key" htmlFor={`bug-key-${index}`} error={errors?.key?.message}>
              <Input id={`bug-key-${index}`} className="font-mono" placeholder="off_by_one" {...register(`templates.${index}.key`)} />
            </FieldRow>
            <FieldRow label="Title" htmlFor={`bug-title-${index}`} error={errors?.title?.message}>
              <Input id={`bug-title-${index}`} {...register(`templates.${index}.title`)} />
            </FieldRow>
          </div>
          <FieldRow label="Description (never shown to candidates)" htmlFor={`bug-desc-${index}`} error={errors?.description?.message}>
            <Textarea id={`bug-desc-${index}`} rows={2} {...register(`templates.${index}.description`)} />
          </FieldRow>

          <div className="grid gap-3 md:grid-cols-[12rem_1fr]">
            <FieldRow label="Transform" htmlFor={`bug-type-${index}`}>
              <Controller
                control={control}
                name={`templates.${index}.transform.type`}
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={(next) => form.setValue(`templates.${index}.transform`, defaultTransform(next as TransformType), { shouldDirty: true })}
                  >
                    <SelectTrigger id={`bug-type-${index}`} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(TRANSFORM_LABELS) as TransformType[]).map((value) => (
                        <SelectItem key={value} value={value}>
                          {TRANSFORM_LABELS[value]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </FieldRow>
            <FieldRow label="Pattern (regular expression)" htmlFor={`bug-pattern-${index}`} error={tfErrors?.pattern?.message}>
              <Input id={`bug-pattern-${index}`} className="font-mono" {...register(tfPath("pattern"))} />
            </FieldRow>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            {type === "regex_replace" ? (
              <>
                <FieldRow label="Replacement" htmlFor={`bug-repl-${index}`} error={tfErrors?.replacement?.message}>
                  <Input id={`bug-repl-${index}`} className="font-mono" {...register(tfPath("replacement"))} />
                </FieldRow>
                <FieldRow label="Flags" htmlFor={`bug-flags-${index}`} error={tfErrors?.flags?.message}>
                  <Input id={`bug-flags-${index}`} className="font-mono" placeholder="i" {...register(tfPath("flags"))} />
                </FieldRow>
              </>
            ) : null}
            {type === "constant_shift" ? (
              <FieldRow label="Delta added to group 1" htmlFor={`bug-delta-${index}`} error={tfErrors?.delta?.message}>
                <Input id={`bug-delta-${index}`} type="number" className="font-mono" {...register(tfPath("delta"), { valueAsNumber: true })} />
              </FieldRow>
            ) : null}
            <FieldRow label="Occurrence (1 = first match)" htmlFor={`bug-occ-${index}`} error={tfErrors?.occurrence?.message}>
              <Input id={`bug-occ-${index}`} type="number" min={1} className="font-mono" {...register(tfPath("occurrence"), { valueAsNumber: true })} />
            </FieldRow>
          </div>

          <FieldRow label="Target tests (tests this defect should break)" htmlFor={`bug-targets-${index}`} error={errors?.targetTestNames?.message}>
            <Controller
              control={control}
              name={`templates.${index}.targetTestNames`}
              render={({ field }) => <TestMultiSelect id={`bug-targets-${index}`} options={testNames} value={field.value} onChange={field.onChange} />}
            />
          </FieldRow>
          <FieldRow
            label="Localization keywords (2 to 4; the mock model reads them, candidates never do)"
            htmlFor={`bug-keywords-${index}`}
            error={errors?.localizationKeywords?.message ?? errors?.localizationKeywords?.root?.message}
          >
            <Controller
              control={control}
              name={`templates.${index}.localizationKeywords`}
              render={({ field }) => <TagInput id={`bug-keywords-${index}`} max={4} value={field.value} onChange={field.onChange} />}
            />
          </FieldRow>

          {preview ? <PreviewPanel result={preview} language={row?.language ?? "python"} /> : null}
        </div>
      ) : null}
    </li>
  );
}

export function BugCatalogTab(props: TabProps) {
  const { challenge, challengeId, onRefresh, shared } = props;
  const languages = challenge?.languages ?? [...LANGUAGES];
  const scope = tabScope("bugs", challenge?.slug);
  const [active, setActive] = useState<AdminLanguage>(languages[0] ?? "python");
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
  const [deleteIndex, setDeleteIndex] = useState<number | null>(null);

  const form = useForm<FormValues>({
    resolver: zodResolver(bugTemplatesSchema),
    defaultValues: {
      templates: (challenge?.templates ?? []).map((template) => ({
        rowId: template.id,
        language: template.language,
        key: template.key,
        title: template.title,
        description: template.description,
        transform: template.transform,
        targetTestNames: template.targetTestNames,
        localizationKeywords: template.localizationKeywords,
      })),
    },
  });
  const { control, formState } = form;
  const { fields, append, remove } = useFieldArray({ control, name: "templates" });
  const watched = useWatch({ control, name: "templates" });
  const submit = useTabForm(form, props, (values) => saveBugTemplatesAction(challengeId ?? "", values));

  const testNames = challenge?.tests.map((test) => test.name) ?? [];
  const totalTests = testNames.length;
  const visible = fields.map((field, index) => ({ field, index })).filter(({ index }) => watched[index]?.language === active);
  const hasGeneric = watched.some((row) => row.language === active && row.key === "generic_comparison_flip");

  function add(template: TemplateValues) {
    append(template);
    // Open the new row; it has no saved id yet, so track it by its field id after the append.
    setOpenIds((current) => new Set(current).add(`new:${fields.length}`));
  }

  async function preview(index: number) {
    const rowId = watched[index]?.rowId;
    if (!rowId || !challengeId) return;
    shared.setBusy(`preview:${rowId}`);
    try {
      if (formState.isDirty) {
        const ok = await submit();
        if (!ok) return;
      }
      const result = await previewTemplateAction(challengeId, rowId);
      if ("ok" in result && result.ok === true) shared.setPreview(rowId, result);
      else if ("reason" in result) shared.setPreview(rowId, result);
      else
        shared.setPreview(rowId, {
          ok: false,
          reason: "not_found",
          message: result.error === "forbidden" ? "Only the admin persona can preview." : "The request was malformed. Reload the page.",
        });
      onRefresh();
    } catch {
      shared.setPreview(rowId, { ok: false, reason: "timeout", message: "The preview did not reach the server. Check the connection and try again." });
    } finally {
      shared.setBusy(null);
    }
  }

  const rootError = formState.errors.templates?.root?.message ?? formState.errors.templates?.message;
  const deleting = deleteIndex === null ? null : watched[deleteIndex];

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted-foreground">
        Templates are applied to the candidate&apos;s own passing code. Preview applies one to the saved reference and runs all {totalTests} tests; publishing needs a template per language that breaks between 1 and {Math.max(totalTests - 1, 1)}.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={active} onValueChange={(value) => setActive(value as AdminLanguage)}>
          <TabsList variant="line" className={cn("w-fit", INNER_TABS_LIST)}>
            {languages.map((language) => (
              <TabsTrigger
                key={language}
                value={language}
                className={cn("font-mono text-xs", INNER_TABS_TRIGGER)}
                {...triggerIds(scope, language)}
              >
                {language} ({watched.filter((row) => row.language === language).length})
              </TabsTrigger>
            ))}
          </TabsList>
          {/* Empty, hidden panels so each trigger's aria-controls points at an element that exists. */}
          {languages.map((language) => (
            <TabsContent key={language} value={language} forceMount hidden {...panelIds(scope, language)} />
          ))}
        </Tabs>
        <div className="ml-auto flex gap-2">
          <Button type="button" size="sm" variant="outline" disabled={hasGeneric} onClick={() => add(genericFlip(active))}>
            <Wand2 />
            Add generic_comparison_flip
          </Button>
          <Button type="button" size="sm" onClick={() => add(blankTemplate(active))}>
            <Plus />
            Add template
          </Button>
        </div>
      </div>
      <FieldError message={rootError} />

      {visible.length === 0 ? (
        <div className="flex flex-col items-start gap-2 rounded-lg border border-border p-4">
          <p className="text-sm font-medium">0 {active} templates</p>
          <p className="text-sm text-muted-foreground">
            Without one, the injector falls back to the last resort and sessions in {active} cannot reach the debugging phase cleanly.
          </p>
          <Button type="button" size="sm" onClick={() => add(blankTemplate(active))}>
            <Plus />
            Add the first {active} template
          </Button>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {visible.map(({ field, index }) => {
            const rowId = watched[index]?.rowId;
            const stored = challenge?.templates.find((template) => template.id === rowId);
            const openKey = rowId ?? `new:${index}`;
            const previewKey = rowId ? `preview:${rowId}` : null;
            return (
              <TemplateRow
                key={field.id}
                index={index}
                form={form}
                control={control}
                open={openIds.has(openKey)}
                onToggle={() =>
                  setOpenIds((current) => {
                    const next = new Set(current);
                    if (next.has(openKey)) next.delete(openKey);
                    else next.add(openKey);
                    return next;
                  })
                }
                onDelete={() => setDeleteIndex(index)}
                onPreview={() => void preview(index)}
                previewDisabledReason={rowId ? null : "Save the tab to give this template an id, then preview it"}
                previewing={previewKey !== null && shared.busy === previewKey}
                testNames={testNames}
                storedFailed={rowId && !formState.dirtyFields.templates?.[index]?.transform ? (stored?.lastPreviewFailed ?? null) : null}
                totalTests={totalTests}
                preview={rowId ? shared.previews[rowId] : undefined}
              />
            );
          })}
        </ul>
      )}

      <AlertDialog open={deleteIndex !== null} onOpenChange={(open) => !open && setDeleteIndex(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete template {deleting?.key || "new_template"}?</AlertDialogTitle>
            <AlertDialogDescription>
              The template leaves the form now and is removed when you save. Sessions that already injected it keep their stored diff.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep template</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (deleteIndex !== null) remove(deleteIndex);
                setDeleteIndex(null);
              }}
            >
              Delete template
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
