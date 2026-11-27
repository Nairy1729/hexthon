"use client";

import { cn } from "@/lib/utils";
import { useWorkspaceStore } from "./workspace-store";

const LABELS = {
  saved: "Saved",
  saving: "Saving",
  unsaved: "Unsaved",
} as const;

export function AutosaveIndicator() {
  const saveState = useWorkspaceStore((state) => state.saveState);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground",
        saveState === "unsaved" && "text-amber-600 dark:text-amber-400",
      )}
      role="status"
      aria-live="polite"
    >
      <span
        className={cn(
          "size-1.5 bg-current",
          saveState === "saving" && "animate-pulse",
        )}
        aria-hidden="true"
      />
      {LABELS[saveState]}
    </span>
  );
}
