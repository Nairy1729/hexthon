"use client";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { PublicTestDto } from "@/lib/session/queries";
import { cn } from "@/lib/utils";
import { Markdown } from "./Markdown";
import { StatusIcon } from "./TestResultRow";
import { useWorkspaceStore } from "./workspace-store";

function pretty(value: unknown): string {
  return JSON.stringify(value, null, 2) ?? "null";
}

export function ProblemPanel({
  statementMd,
  publicTests,
  hiddenTestCount,
}: {
  statementMd: string;
  publicTests: PublicTestDto[];
  hiddenTestCount: number;
}) {
  const latestRun = useWorkspaceStore((state) => state.runs[0] ?? null);
  const statusOf = (testId: string) => {
    const result = latestRun?.results.find((item) => item.testCaseId === testId);
    return result && result.visibility === "public" ? result.status : null;
  };
  // Public tests failing in the post-injection baseline are marked amber.
  const failsInBaseline = (testId: string) => {
    const status = statusOf(testId);
    return Boolean(latestRun?.isInjectionBaseline && status && status !== "passed");
  };
  return (
    <Tabs defaultValue="problem" className="h-full min-h-0 gap-0">
      <div className="border-b border-border/70 bg-surface-2/40 px-3 py-2">
        <TabsList className="rounded-lg bg-surface-2 p-1">
          <TabsTrigger value="problem" className="rounded-md px-3 py-1 text-xs">Problem</TabsTrigger>
          <TabsTrigger value="tests" className="rounded-md px-3 py-1 text-xs gap-1.5">
            Tests
            <span className="flex size-4 items-center justify-center rounded-full bg-border font-mono text-[10px] text-muted-foreground">
              {publicTests.length}
            </span>
          </TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="problem" className="min-h-0 overflow-y-auto">
        <div className="px-4 py-3">
          <Markdown>{statementMd}</Markdown>
        </div>
      </TabsContent>
      <TabsContent value="tests" className="flex min-h-0 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto">
          {publicTests.length === 0 ? (
            <p className="px-4 py-3 text-sm text-muted-foreground">
              0 public tests for this challenge.
            </p>
          ) : (
            <Accordion type="multiple" className="px-3">
              {publicTests.map((test) => (
                <AccordionItem
                  key={test.id}
                  value={test.id}
                  className={cn(failsInBaseline(test.id) && "bg-warn/10")}
                >
                  <AccordionTrigger className="items-center font-mono text-xs">
                    <span className="flex min-w-0 items-center gap-2">
                      {statusOf(test.id) ? (
                        <StatusIcon status={statusOf(test.id) ?? "failed"} />
                      ) : null}
                      <span className="truncate">{test.name}</span>
                    </span>
                  </AccordionTrigger>
                  <AccordionContent>
                    <div className="flex flex-col gap-2 pb-2">
                      <div>
                        <p className="mb-1 text-xs text-muted-foreground">args</p>
                        <pre className="overflow-x-auto rounded-md border border-border bg-muted p-2 font-mono text-xs">
                          {pretty(test.args)}
                        </pre>
                      </div>
                      <div>
                        <p className="mb-1 text-xs text-muted-foreground">expected</p>
                        <pre className="overflow-x-auto rounded-md border border-border bg-muted p-2 font-mono text-xs">
                          {pretty(test.expected)}
                        </pre>
                      </div>
                    </div>
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          )}
        </div>
        <p className="border-t border-border px-4 py-2 font-mono text-xs text-muted-foreground">
          {hiddenTestCount} hidden {hiddenTestCount === 1 ? "test is" : "tests are"}{" "}
          evaluated on run
        </p>
      </TabsContent>
    </Tabs>
  );
}
