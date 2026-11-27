"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRef } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { saveDetailsAction } from "@/app/actions/admin";
import { Checkbox } from "@/components/ui/checkbox";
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
import dynamic from "next/dynamic";
import {
  DIFFICULTIES,
  LANGUAGES,
  TIME_LIMIT_RANGE,
  TOKEN_BUDGET_RANGE,
  detailsSchema,
  slugify,
  type DetailsInput,
} from "@/lib/admin/schemas";
import type { TabProps } from "./editor-types";
import { FieldError } from "./FieldError";
import { useTabForm } from "./useTabForm";

// Loaded when the preview first renders: react-markdown is about 160 kB of the editor's first load.
const Markdown = dynamic(() => import("@/components/workspace/Markdown").then((module) => module.Markdown), {
  loading: () => <p className="text-xs text-muted-foreground">Rendering preview</p>,
});

const STARTER = `Describe the problem in one or two paragraphs. Say what the function receives and what it returns.

## Constraints

- State input limits and edge cases the tests cover.

## Examples

\`\`\`
f(1) -> 2
\`\`\`
`;

export function DetailsTab(props: TabProps) {
  const { challenge, challengeId } = props;
  const form = useForm<DetailsInput>({
    resolver: zodResolver(detailsSchema),
    defaultValues: {
      title: challenge?.title ?? "",
      slug: challenge?.slug ?? "",
      difficulty: challenge?.difficulty ?? "medium",
      languages: challenge?.languages ?? ["python", "javascript"],
      timeLimitMin: challenge?.timeLimitMin ?? 45,
      tokenBudget: challenge?.tokenBudget ?? 20_000,
      entry: challenge?.entry ?? { python: "", javascript: "" },
      statementMd: challenge?.statementMd ?? STARTER,
    },
  });
  const { register, control, setValue, formState } = form;
  const { errors } = formState;
  // The slug follows the title until the admin edits it, or when it was saved before.
  const slugTouched = useRef(Boolean(challenge?.slug));

  useTabForm(form, props, (values) => saveDetailsAction(challengeId, values));

  const statement = useWatch({ control, name: "statementMd" });
  const languages = useWatch({ control, name: "languages" });

  const titleField = register("title");
  const slugField = register("slug");

  return (
    <form className="flex flex-col gap-4" onSubmit={(event) => event.preventDefault()} noValidate>
      <section className="grid gap-3 md:grid-cols-2">
        <div className="flex flex-col gap-1">
          <Label htmlFor="title">Title</Label>
          <Input
            id="title"
            {...titleField}
            onChange={(event) => {
              void titleField.onChange(event);
              if (!slugTouched.current) {
                setValue("slug", slugify(event.target.value), { shouldDirty: true, shouldValidate: formState.isSubmitted });
              }
            }}
          />
          <FieldError message={errors.title?.message} />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="slug">Slug</Label>
          <Input
            id="slug"
            className="font-mono"
            {...slugField}
            onChange={(event) => {
              slugTouched.current = true;
              void slugField.onChange(event);
            }}
          />
          <FieldError message={errors.slug?.message} />
        </div>

        <div className="flex flex-col gap-1">
          <Label htmlFor="difficulty">Difficulty</Label>
          <Controller
            control={control}
            name="difficulty"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="difficulty" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DIFFICULTIES.map((value) => (
                    <SelectItem key={value} value={value}>
                      {value[0]?.toUpperCase()}
                      {value.slice(1)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </div>

        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-sm font-medium">Languages</legend>
          <div className="flex h-8 items-center gap-4">
            <Controller
              control={control}
              name="languages"
              render={({ field }) => (
                <>
                  {LANGUAGES.map((language) => {
                    const checked = field.value.includes(language);
                    return (
                      <label key={language} className="flex items-center gap-2 text-sm">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(next) =>
                            field.onChange(
                              next === true
                                ? LANGUAGES.filter((item) => item === language || field.value.includes(item))
                                : field.value.filter((item) => item !== language),
                            )
                          }
                        />
                        <span className="font-mono text-xs">{language}</span>
                      </label>
                    );
                  })}
                </>
              )}
            />
          </div>
          <FieldError message={errors.languages?.message ?? errors.languages?.root?.message} />
        </fieldset>

        <div className="flex flex-col gap-1">
          <Label htmlFor="timeLimitMin">Time limit (minutes)</Label>
          <Input
            id="timeLimitMin"
            type="number"
            inputMode="numeric"
            min={TIME_LIMIT_RANGE.min}
            max={TIME_LIMIT_RANGE.max}
            className="font-mono"
            {...register("timeLimitMin", { valueAsNumber: true })}
          />
          <FieldError message={errors.timeLimitMin?.message} />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="tokenBudget">Token budget</Label>
          <Input
            id="tokenBudget"
            type="number"
            inputMode="numeric"
            min={TOKEN_BUDGET_RANGE.min}
            max={TOKEN_BUDGET_RANGE.max}
            className="font-mono"
            {...register("tokenBudget", { valueAsNumber: true })}
          />
          <FieldError message={errors.tokenBudget?.message} />
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <div>
          <h2 className="text-sm font-medium">Entry function</h2>
          <p className="text-xs text-muted-foreground">
            The name the test harness calls in each language. Candidates see it in the prompt context.
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {LANGUAGES.map((language) => {
            const enabled = languages.includes(language);
            return (
              <div key={language} className="flex flex-col gap-1">
                <Label htmlFor={`entry-${language}`}>
                  {language} {enabled ? "" : "(not offered)"}
                </Label>
                <Input
                  id={`entry-${language}`}
                  className="font-mono"
                  disabled={!enabled}
                  placeholder={language === "python" ? "run_lru" : "runLru"}
                  {...register(`entry.${language}`)}
                />
                <FieldError message={errors.entry?.[language]?.message} />
              </div>
            );
          })}
        </div>
      </section>

      <section className="flex flex-col gap-1">
        <div className="flex items-baseline justify-between">
          <Label htmlFor="statementMd">Problem statement (Markdown)</Label>
          <span className="font-mono text-xs text-muted-foreground">{statement.trim().length} characters</span>
        </div>
        <div className="grid min-h-96 gap-0 overflow-hidden rounded-lg border border-border md:grid-cols-2">
          <Textarea
            id="statementMd"
            spellCheck={false}
            className="min-h-96 resize-none rounded-none border-0 border-r border-border font-mono text-xs focus-visible:ring-0"
            {...register("statementMd")}
          />
          <div role="region" tabIndex={0} className="max-h-[32rem] overflow-y-auto px-3 py-2" aria-label="Statement preview">
            {statement.trim() === "" ? (
              <p className="text-sm text-muted-foreground">Nothing to preview. Type Markdown on the left.</p>
            ) : (
              <Markdown>{statement}</Markdown>
            )}
          </div>
        </div>
        <FieldError message={errors.statementMd?.message} />
      </section>
    </form>
  );
}
