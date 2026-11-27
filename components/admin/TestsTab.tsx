"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowDown, ArrowUp, FileJson, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { saveTestsAction } from "@/app/actions/admin";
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
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  importedTestsSchema,
  testsSchema,
  WEIGHT_RANGE,
  type TestRowInput,
  type TestsInput,
} from "@/lib/admin/schemas";
import type { TabProps } from "./editor-types";
import { FieldError } from "./FieldError";
import { useTabForm } from "./useTabForm";

const NEW_ROW: TestRowInput = { name: "", visibility: "hidden", weight: 1, args: "[]", expected: "null" };

function pretty(value: unknown): string {
  return JSON.stringify(value, null, 2) ?? "null";
}

function ImportDialog({
  open,
  onOpenChange,
  onImport,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImport: (rows: TestRowInput[], mode: "append" | "replace") => void;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  function submit(mode: "append" | "replace") {
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      setError("This is not valid JSON. Paste an array of tests.");
      return;
    }
    const parsed = importedTestsSchema.safeParse(json);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setError(`${issue?.path.length ? `Item ${String(issue.path[0] ?? "")}: ` : ""}${issue?.message ?? "The array does not match the seed shape."}`);
      return;
    }
    onImport(
      parsed.data.map((item) => ({
        name: item.name,
        visibility: item.visibility,
        weight: item.weight ?? 1,
        args: pretty(item.inputJson.args),
        expected: pretty(item.expectedJson ?? null),
      })),
      mode,
    );
    setText("");
    setError(null);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Import tests from JSON</DialogTitle>
          <DialogDescription>
            Paste an array in the seed shape. Imported rows stay unsaved until you press Save.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setError(null);
          }}
          spellCheck={false}
          rows={12}
          className="font-mono text-xs"
          placeholder={'[\n  { "name": "empty_input", "inputJson": { "args": [[]] }, "expectedJson": [], "visibility": "public", "weight": 1 }\n]'}
          aria-label="Tests JSON"
        />
        <FieldError message={error ?? undefined} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" variant="outline" disabled={text.trim() === ""} onClick={() => submit("append")}>
            Append
          </Button>
          <Button type="button" disabled={text.trim() === ""} onClick={() => submit("replace")}>
            Replace all
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function TestsTab(props: TabProps) {
  const { challenge, challengeId } = props;
  const form = useForm<TestsInput>({
    resolver: zodResolver(testsSchema),
    defaultValues: {
      tests: (challenge?.tests ?? []).map((test) => ({
        rowId: test.id,
        name: test.name,
        visibility: test.visibility,
        weight: test.weight,
        args: test.args,
        expected: test.expected,
      })),
    },
  });
  const { register, control, formState } = form;
  const { fields, append, remove, move, replace } = useFieldArray({ control, name: "tests" });
  const [deleteIndex, setDeleteIndex] = useState<number | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const rows = useWatch({ control, name: "tests" });
  const rootError = formState.errors.tests?.root?.message ?? formState.errors.tests?.message;

  useTabForm(form, props, (values) => saveTestsAction(challengeId ?? "", values));

  const publicCount = rows.filter((row) => row.visibility === "public").length;
  const hiddenCount = rows.length - publicCount;
  const totalWeight = rows.reduce((sum, row) => sum + (Number.isFinite(row.weight) ? row.weight : 0), 0);

  function addRow() {
    append({ ...NEW_ROW });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-mono text-xs text-muted-foreground">
          {rows.length} {rows.length === 1 ? "test" : "tests"} · {publicCount} public · {hiddenCount} hidden · weight {totalWeight}
        </p>
        <div className="ml-auto flex gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => setImportOpen(true)}>
            <FileJson />
            Import JSON
          </Button>
          <Button type="button" size="sm" onClick={addRow}>
            <Plus />
            Add test
          </Button>
        </div>
      </div>
      {challenge && challenge.tests.length > 0 ? (
        <Alert>
          <AlertDescription>
            Saving changed tests clears the stored reference verification and bug-template previews. Verify and preview again before publishing.
          </AlertDescription>
        </Alert>
      ) : null}
      <FieldError message={rootError} />

      {fields.length === 0 ? (
        <div className="flex flex-col items-start gap-2 rounded-lg border border-border p-4">
          <p className="text-sm font-medium">0 tests</p>
          <p className="text-sm text-muted-foreground">
            Publishing needs at least 3 public and 3 hidden tests. Add them one by one or import the seed JSON.
          </p>
          <Button type="button" size="sm" onClick={addRow}>
            <Plus />
            Add the first test
          </Button>
        </div>
      ) : (
        <ol className="flex flex-col gap-2">
          {fields.map((field, index) => {
            const rowErrors = formState.errors.tests?.[index];
            return (
              <li key={field.id} className="rounded-lg border border-border">
                <div className="flex items-center gap-2 border-b border-border px-2 py-1">
                  <span className="w-6 font-mono text-xs text-muted-foreground">{index + 1}</span>
                  <Button type="button" size="icon-xs" variant="ghost" aria-label={`Move test ${index + 1} up`} disabled={index === 0} onClick={() => move(index, index - 1)}>
                    <ArrowUp />
                  </Button>
                  <Button type="button" size="icon-xs" variant="ghost" aria-label={`Move test ${index + 1} down`} disabled={index === fields.length - 1} onClick={() => move(index, index + 1)}>
                    <ArrowDown />
                  </Button>
                  <span className="min-w-0 flex-1 truncate font-mono text-xs">{rows[index]?.name || "unnamed"}</span>
                  <Button type="button" size="icon-xs" variant="ghost" aria-label={`Delete test ${index + 1}`} onClick={() => setDeleteIndex(index)}>
                    <Trash2 />
                  </Button>
                </div>
                <div className="grid gap-3 p-3 md:grid-cols-[1fr_8rem_6rem]">
                  <div className="flex flex-col gap-1">
                    <Label htmlFor={`test-name-${index}`}>Name</Label>
                    <Input id={`test-name-${index}`} className="font-mono" placeholder="empty_input" {...register(`tests.${index}.name`)} />
                    <FieldError message={rowErrors?.name?.message} />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor={`test-vis-${index}`}>Visibility</Label>
                    <Controller
                      control={control}
                      name={`tests.${index}.visibility`}
                      render={({ field: select }) => (
                        <Select value={select.value} onValueChange={select.onChange}>
                          <SelectTrigger id={`test-vis-${index}`} className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="public">Public</SelectItem>
                            <SelectItem value="hidden">Hidden</SelectItem>
                          </SelectContent>
                        </Select>
                      )}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor={`test-weight-${index}`}>Weight</Label>
                    <Input
                      id={`test-weight-${index}`}
                      type="number"
                      min={WEIGHT_RANGE.min}
                      max={WEIGHT_RANGE.max}
                      className="font-mono"
                      {...register(`tests.${index}.weight`, { valueAsNumber: true })}
                    />
                    <FieldError message={rowErrors?.weight?.message} />
                  </div>
                  <div className="flex flex-col gap-1 md:col-span-2">
                    <Label htmlFor={`test-args-${index}`}>Args (JSON array)</Label>
                    <Textarea id={`test-args-${index}`} rows={3} spellCheck={false} className="font-mono text-xs" {...register(`tests.${index}.args`)} />
                    <FieldError message={rowErrors?.args?.message} />
                  </div>
                  <div className="flex flex-col gap-1 md:col-span-1">
                    <Label htmlFor={`test-expected-${index}`}>Expected (JSON)</Label>
                    <Textarea id={`test-expected-${index}`} rows={3} spellCheck={false} className="font-mono text-xs" {...register(`tests.${index}.expected`)} />
                    <FieldError message={rowErrors?.expected?.message} />
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <ImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImport={(imported, mode) => {
          if (mode === "replace") replace(imported);
          else append(imported);
          form.setValue("tests", form.getValues("tests"), { shouldDirty: true });
        }}
      />

      <AlertDialog open={deleteIndex !== null} onOpenChange={(open) => !open && setDeleteIndex(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete test {deleteIndex === null ? "" : `${deleteIndex + 1}, ${rows[deleteIndex]?.name || "unnamed"}`}?</AlertDialogTitle>
            <AlertDialogDescription>
              The row leaves the form now and is removed from the challenge when you save. Existing scorecards keep their evidence.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep test</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (deleteIndex !== null) remove(deleteIndex);
                setDeleteIndex(null);
              }}
            >
              Delete test
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
