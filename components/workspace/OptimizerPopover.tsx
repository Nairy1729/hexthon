"use client";

import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { TECHNIQUE_LEGEND } from "@/lib/tokens/legend";
import { TECHNIQUE_KEYS } from "@/lib/tokens/types";
import { useWorkspaceStore, useWorkspaceStoreApi } from "./workspace-store";

/** Admin only: turns each technique on or off for the next generate request. */
export function OptimizerPopover() {
  const store = useWorkspaceStoreApi();
  const flags = useWorkspaceStore((state) => state.techniqueFlags);
  const enabled = TECHNIQUE_KEYS.filter((key) => flags[key]).length;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="xs" className="text-xs">
          <SlidersHorizontal />
          Optimizer
          <span className="font-mono text-muted-foreground">{enabled}/4</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label="Prompt optimizer" align="end" className="w-80 p-3">
        <div className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold">Context optimizer</h3>
          <ul className="flex flex-col gap-2">
            {TECHNIQUE_KEYS.map((key) => (
              <li key={key} className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <Label htmlFor={`optimizer-${key}`} className="font-mono text-xs">
                    {key}
                  </Label>
                  <span className="text-xs text-muted-foreground">{TECHNIQUE_LEGEND[key]}</span>
                </div>
                <Switch
                  id={`optimizer-${key}`}
                  size="sm"
                  checked={flags[key]}
                  onCheckedChange={(checked) => store.getState().setTechniqueFlag(key, checked)}
                />
              </li>
            ))}
          </ul>
          <p className="border-t border-border pt-2 text-xs text-muted-foreground">
            Visible to admins for evaluation only. With all four off, each request sends the full
            history.
          </p>
        </div>
      </PopoverContent>
    </Popover>
  );
}
