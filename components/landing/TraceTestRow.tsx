import { Check, Minus, X } from "lucide-react";
import type { RowState } from "@/lib/landing/timeline";
import { cn } from "@/lib/utils";

const TONE: Record<RowState, string> = {
  idle: "text-muted-foreground",
  pass: "text-pass",
  fail: "text-fail",
};

/** One test result row, the plain-props copy of the workspace results row. */
export function TraceTestRow({ name, visibility, state }: { name: string; visibility: "public" | "hidden"; state: RowState }) {
  const Icon = state === "pass" ? Check : state === "fail" ? X : Minus;
  return (
    <li
      className={cn(
        "flex h-5 items-center gap-1.5 border-l-2 px-1.5 transition-colors",
        state === "pass" ? "border-l-pass" : state === "fail" ? "border-l-fail bg-fail/10" : "border-l-transparent",
      )}
    >
      <Icon className={cn("size-3 shrink-0", TONE[state])} aria-hidden="true" />
      <span className={cn("min-w-0 flex-1 truncate font-mono text-[11px]", state === "fail" ? "text-fail" : "text-foreground")}>{name}</span>
      <span className="font-mono text-[11px] text-muted-foreground">{visibility === "hidden" ? "H" : "P"}</span>
    </li>
  );
}
