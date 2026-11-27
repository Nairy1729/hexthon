"use client";

import { ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** Picks test names from the saved tests of the challenge. */
export function TestMultiSelect({
  options,
  value,
  onChange,
  id,
}: {
  options: string[];
  value: string[];
  onChange: (value: string[]) => void;
  id?: string;
}) {
  const unknown = value.filter((name) => !options.includes(name));
  const all = [...options, ...unknown];
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button id={id} type="button" variant="outline" className="w-full justify-between font-normal">
          <span className="truncate font-mono text-xs">
            {value.length === 0 ? "No target tests (generic)" : `${value.length} of ${options.length} tests: ${value.join(", ")}`}
          </span>
          <ChevronsUpDown />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="max-h-72 w-72 overflow-y-auto p-1">
        {all.length === 0 ? (
          <p className="px-2 py-2 text-xs text-muted-foreground">0 saved tests. Add tests on the Tests tab first.</p>
        ) : (
          all.map((name) => {
            const checked = value.includes(name);
            return (
              <label key={name} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted">
                <Checkbox
                  checked={checked}
                  onCheckedChange={(next) => onChange(next === true ? [...value, name] : value.filter((item) => item !== name))}
                />
                <span className="font-mono text-xs">{name}</span>
                {options.includes(name) ? null : <span className="text-xs text-red-600 dark:text-red-400">unknown</span>}
              </label>
            );
          })
        )}
      </PopoverContent>
    </Popover>
  );
}
