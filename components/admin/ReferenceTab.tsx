"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { AlertTriangle, Check, Loader2, Play } from "lucide-react";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { saveReferenceAction, verifyReferenceAction } from "@/app/actions/admin";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { VERIFY_MAX_AGE_MS } from "@/lib/admin/publishChecklist";
import type { SaveResult } from "@/lib/admin/mutations";
import { LANGUAGES, type AdminLanguage } from "@/lib/admin/schemas";
import { RelativeTime } from "@/components/shell/RelativeTime";
import { cn } from "@/lib/utils";
import { AdminRunResults } from "./AdminRunResults";
import { CodeEditor } from "./LazyCodeEditor";
import type { TabProps } from "./editor-types";
import { FieldError } from "./FieldError";
import { INNER_TABS_LIST, INNER_TABS_TRIGGER } from "./inner-tabs";
import { panelIds, tabScope, triggerIds } from "./tab-ids";
import { useTabForm } from "./useTabForm";

const formSchema = z.object({
  python: z.string(),
  javascript: z.string(),
});
type FormValues = z.infer<typeof formSchema>;

function VerifiedChip({ reference }: { reference: { lastVerifiedAt: string | null; lastVerifiedPassed: boolean | null } | undefined }) {
  if (!reference) return <Badge variant="secondary">No solution saved</Badge>;
  if (!reference.lastVerifiedAt) {
    return (
      <Badge variant="outline" className="border-warn/40 text-warn-ink">
        Not verified
      </Badge>
    );
  }
  if (reference.lastVerifiedPassed !== true) {
    return (
      <Badge variant="outline" className="border-fail/40 text-fail">
        Failed verification
      </Badge>
    );
  }
  const stale = Date.now() - new Date(reference.lastVerifiedAt).getTime() > VERIFY_MAX_AGE_MS;
  return (
    <Badge
      variant="outline"
      className={cn(stale ? "border-warn/40 text-warn-ink" : "border-pass/40 text-pass")}
    >
      <Check />
      {stale ? "Stale, " : "Passed "}
      <RelativeTime iso={reference.lastVerifiedAt} />
    </Badge>
  );
}

export function ReferenceTab(props: TabProps) {
  const { challenge, challengeId, onRefresh, shared } = props;
  const languages = challenge?.languages ?? [...LANGUAGES];
  const saved = (language: AdminLanguage) => challenge?.references.find((reference) => reference.language === language);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      python: saved("python")?.code ?? "",
      javascript: saved("javascript")?.code ?? "",
    },
  });
  const scope = tabScope("reference", challenge?.slug);
  const [active, setActive] = useState<AdminLanguage>(languages[0] ?? "python");
  const verifying = shared.busy?.startsWith("verify:") ? (shared.busy.slice(7) as AdminLanguage) : null;
  const results = shared.verifyResults;
  const setResult = shared.setVerifyResult;

  const submit = useTabForm(form, props, async (values): Promise<SaveResult | { ok: false; error: "invalid"; fields: Record<string, string> }> => {
    let last: SaveResult | null = null;
    const fields: Record<string, string> = {};
    for (const language of languages) {
      const code = values[language];
      if (code === (saved(language)?.code ?? "")) continue;
      if (code.trim() === "") {
        fields[language] = `Paste the ${language} reference solution`;
        continue;
      }
      const result = await saveReferenceAction(challengeId ?? "", { language, code });
      if (!result.ok) {
        if (result.error === "invalid") Object.assign(fields, Object.fromEntries(Object.entries(result.fields).map(([key, message]) => [key === "code" ? language : key, message])));
        else return result.error === "not_found" ? { ok: false, error: "not_found" } : { ok: false, error: "invalid", fields: { [language]: "The save was refused." } };
      } else {
        last = result;
      }
    }
    if (Object.keys(fields).length > 0) return { ok: false, error: "invalid", fields };
    if (last) return last;
    return { ok: true, id: challengeId ?? "", updatedAt: challenge?.updatedAt ?? "", checklist: challenge?.checklist ?? { items: [], passed: false, failing: [] } };
  });

  async function verify(language: AdminLanguage) {
    shared.setBusy(`verify:${language}`);
    try {
      if (form.formState.dirtyFields[language]) {
        const ok = await submit();
        if (!ok) return;
      }
      const result = await verifyReferenceAction(challengeId ?? "", language);
      if ("ok" in result && result.ok === true) {
        setResult(language, result);
      } else if ("reason" in result) {
        setResult(language, result);
      } else {
        setResult(language, {
          ok: false,
          reason: "not_found",
          message: result.error === "forbidden" ? "Only the admin persona can verify." : "The request was malformed. Reload the page.",
        });
      }
      onRefresh();
    } catch {
      setResult(language, { ok: false, reason: "timeout", message: "The verification did not reach the server. Check the connection and try again." });
    } finally {
      shared.setBusy(null);
    }
  }

  const errors = form.formState.errors;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted-foreground">
        Verify runs the saved solution against every test, hidden ones included, with the local executor. Publishing needs a passing verification from the last 24 hours.
      </p>
      <Tabs value={active} onValueChange={(value) => setActive(value as AdminLanguage)} className="gap-3">
        <TabsList variant="line" className={cn("w-fit", INNER_TABS_LIST)}>
          {languages.map((language) => (
            <TabsTrigger
              key={language}
              value={language}
              className={cn("font-mono text-xs", INNER_TABS_TRIGGER)}
              {...triggerIds(scope, language)}
            >
              {language}
            </TabsTrigger>
          ))}
        </TabsList>
        {languages.map((language) => {
          const result = results[language];
          return (
            <TabsContent key={language} value={language} className="flex flex-col gap-3" {...panelIds(scope, language)}>
              <div className="flex flex-wrap items-center gap-2">
                <VerifiedChip reference={saved(language)} />
                <span className="font-mono text-xs text-muted-foreground">entry {challenge?.entry[language] || "not set"}</span>
                <Button
                  type="button"
                  size="sm"
                  className="ml-auto"
                  disabled={verifying !== null || !challengeId}
                  onClick={() => void verify(language)}
                >
                  {verifying === language ? <Loader2 className="animate-spin" /> : <Play />}
                  {verifying === language ? `Running ${challenge?.tests.length ?? 0} tests` : "Verify"}
                </Button>
              </div>
              <Controller
                control={form.control}
                name={language}
                render={({ field }) => (
                  <CodeEditor label={`${language} reference solution`} language={language} value={field.value} onChange={field.onChange} />
                )}
              />
              <FieldError message={errors[language]?.message} />

              {result && !result.ok ? (
                <Alert variant="destructive">
                  <AlertTriangle />
                  <AlertTitle>Verification did not run</AlertTitle>
                  <AlertDescription>{result.message}</AlertDescription>
                </Alert>
              ) : null}
              {result && result.ok ? (
                <>
                  {result.passed ? null : (
                    <Alert variant="destructive">
                      <AlertTriangle />
                      <AlertTitle>
                        {result.run.passedCount} of {result.run.totalCount} tests pass; publishing is blocked
                      </AlertTitle>
                      <AlertDescription>Fix the solution or the failing tests, save, and verify again.</AlertDescription>
                    </Alert>
                  )}
                  <AdminRunResults run={result.run} title={`${language} verification`} />
                </>
              ) : null}
            </TabsContent>
          );
        })}
      </Tabs>
    </div>
  );
}
