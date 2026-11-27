"use client";

import { Check, ListChecks, X } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { ChecklistResult, EditorTab } from "@/lib/admin/publishChecklist";
import { cn } from "@/lib/utils";

export function ChecklistPopover({
  checklist,
  challengeId,
  onNavigate,
}: {
  checklist: ChecklistResult | null;
  challengeId: string | null;
  onNavigate: (tab: EditorTab) => void;
}) {
  const total = checklist?.items.length ?? 0;
  const passing = total - (checklist?.failing.length ?? 0);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" size="sm" variant="outline" disabled={!checklist}>
          <ListChecks />
          Checklist
          <Badge
            variant="outline"
            className={cn(
              "font-mono",
              checklist?.passed
                ? "border-emerald-600/40 text-emerald-700 dark:text-emerald-400"
                : "border-amber-600/40 text-amber-700 dark:text-amber-400",
            )}
          >
            {passing}/{total}
          </Badge>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 p-0">
        <div className="border-b border-border px-3 py-2">
          <p className="text-sm font-medium">Publish checklist</p>
          <p className="text-xs text-muted-foreground">
            {checklist?.passed
              ? `All ${total} checks pass. Publishing will go through.`
              : `${checklist?.failing.length ?? 0} of ${total} checks fail. Publishing refuses until they pass.`}
          </p>
        </div>
        <ul className="max-h-96 divide-y divide-border overflow-y-auto">
          {(checklist?.items ?? []).map((item) => (
            <li key={item.key} className="flex items-start gap-2 px-3 py-2">
              {item.passed ? (
                <Check className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-label="Passes" />
              ) : (
                <X className="mt-0.5 size-4 shrink-0 text-red-600 dark:text-red-400" aria-label="Fails" />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium">{item.label}</p>
                <p className="text-xs text-muted-foreground">{item.detail}</p>
              </div>
              {!item.passed && challengeId ? (
                <Link
                  href={`/admin/challenges/${challengeId}/edit?tab=${item.tab}`}
                  scroll={false}
                  onClick={() => onNavigate(item.tab)}
                  className="shrink-0 text-xs text-indigo-600 underline underline-offset-2 dark:text-indigo-400"
                >
                  Fix
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
