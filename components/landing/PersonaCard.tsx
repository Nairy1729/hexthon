import { setPersona } from "@/app/actions/persona";
import { buttonVariants } from "@/components/ui/button";
import type { Persona } from "@/lib/persona";
import { cn } from "@/lib/utils";

/**
 * One persona entry point. The whole card is a single submit button, so a click
 * anywhere sets the persona cookie and navigates, with or without JavaScript.
 */
export function PersonaCard({
  persona,
  title,
  description,
  stat,
  statLabel,
  action,
}: {
  persona: Persona;
  title: string;
  description: string;
  stat: string;
  statLabel: string;
  action: string;
}) {
  return (
    <form action={setPersona.bind(null, persona)} className="flex">
      <button
        type="submit"
        className="group flex w-full flex-col gap-3 rounded-card border border-border bg-card p-4 text-left transition-colors hover:border-primary focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <span className="text-base font-semibold">{title}</span>
        <span className="min-h-10 text-sm text-muted-foreground">{description}</span>
        <span className="flex items-baseline gap-2 border-t border-border pt-3">
          <span className="font-mono text-lg font-semibold">{stat}</span>
          <span className="text-xs text-muted-foreground">{statLabel}</span>
        </span>
        <span className={cn(buttonVariants({ variant: "default", size: "sm" }), "w-fit")}>{action}</span>
      </button>
    </form>
  );
}
