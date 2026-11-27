"use client";

import { useTransition } from "react";
import { setPersona } from "@/app/actions/persona";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Persona } from "@/lib/persona";

const LABELS: Record<Persona, string> = {
  admin: "Admin",
  candidate: "Candidate",
  evaluator: "Evaluator",
};

export function PersonaSwitcher({ persona }: { persona: Persona }) {
  const [pending, startTransition] = useTransition();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" disabled={pending}>
          {pending ? "Switching persona" : LABELS[persona]}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {(Object.keys(LABELS) as Persona[]).map((value) => (
          <DropdownMenuItem
            key={value}
            onSelect={() => {
              startTransition(() => {
                void setPersona(value);
              });
            }}
          >
            {LABELS[value]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
