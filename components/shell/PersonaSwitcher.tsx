"use client";

import { useTransition } from "react";
import { ChevronDown, Code2, Loader2, Shield, Sparkles } from "lucide-react";
import { setPersona } from "@/app/actions/persona";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Persona } from "@/lib/persona";
import { cn } from "@/lib/utils";

const PERSONA_CONFIG: Record<
  Persona,
  { label: string; desc: string; icon: typeof Code2; badgeClass: string }
> = {
  candidate: {
    label: "Candidate",
    desc: "Interactive workspace & real-time tests",
    icon: Code2,
    badgeClass: "text-emerald-500",
  },
  evaluator: {
    label: "Evaluator",
    desc: "Scorecards, replays & Gemini debrief",
    icon: Sparkles,
    badgeClass: "text-primary",
  },
  admin: {
    label: "Admin",
    desc: "Challenge authoring & platform config",
    icon: Shield,
    badgeClass: "text-amber-500",
  },
};

export function PersonaSwitcher({ persona }: { persona: Persona }) {
  const [pending, startTransition] = useTransition();
  const CurrentIcon = PERSONA_CONFIG[persona].icon;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          disabled={pending}
          className="h-8 gap-2 border-border/80 bg-background/60 px-2.5 font-medium shadow-2xs backdrop-blur-xs transition-all hover:border-primary/40 active:scale-95"
        >
          {pending ? (
            <Loader2 className="size-3.5 animate-spin text-primary" />
          ) : (
            <CurrentIcon className={cn("size-3.5", PERSONA_CONFIG[persona].badgeClass)} />
          )}
          <span className="text-xs">{PERSONA_CONFIG[persona].label}</span>
          <ChevronDown className="size-3 text-muted-foreground opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56 p-1.5 shadow-xl">
        <DropdownMenuLabel className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Switch Persona
        </DropdownMenuLabel>
        <DropdownMenuSeparator className="my-1" />
        {(Object.keys(PERSONA_CONFIG) as Persona[]).map((value) => {
          const config = PERSONA_CONFIG[value];
          const Icon = config.icon;
          const isSelected = persona === value;

          return (
            <DropdownMenuItem
              key={value}
              className={cn(
                "flex items-start gap-2.5 rounded-lg p-2 cursor-pointer transition-colors",
                isSelected && "bg-primary/10 text-primary font-medium",
              )}
              onSelect={() => {
                if (isSelected) return;
                startTransition(() => {
                  void setPersona(value);
                });
              }}
            >
              <div
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-md border border-border/60 bg-muted/40",
                  isSelected && "border-primary/30 bg-primary/15 text-primary",
                )}
              >
                <Icon className="size-3.5" />
              </div>
              <div className="flex flex-col">
                <span className="text-xs font-semibold leading-none">{config.label}</span>
                <span className="text-[10px] text-muted-foreground leading-tight mt-0.5">{config.desc}</span>
              </div>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

