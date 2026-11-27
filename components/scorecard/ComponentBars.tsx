import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TONE_BAR, formatUtc, percentOf, toneForPercent } from "@/lib/scoring/display";
import type { ScoreComponent, ScoreOverride } from "@/lib/db/schema";
import { effectiveComponents } from "@/lib/scoring/overrides";
import { COMPONENT_LABELS } from "@/lib/scoring/types";
import { OverrideControls } from "./OverrideControls";

/**
 * The four components as bars. Each expands to its criteria and the evidence for every point.
 * With `overridable` (evaluator view), an override replaces the shown score and the computed one
 * stays beside it, struck through.
 */
export function ComponentBars({
  components,
  overrides = [],
  overridable,
}: {
  components: ScoreComponent[];
  overrides?: ScoreOverride[];
  overridable?: { sessionId: string };
}) {
  const effective = effectiveComponents(components, overrides);
  return (
    <Accordion type="multiple" className="w-full">
      {components.map((component, index) => {
        const item = effective[index];
        const shown = item?.score ?? component.score;
        const override = item?.override ?? null;
        const percent = percentOf(shown, component.max);
        return (
          <AccordionItem key={component.key} value={component.key} className="border-border">
            <AccordionTrigger className="px-3 py-2 hover:no-underline">
              <div className="flex w-full flex-col gap-1.5 pr-2">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="flex items-center gap-2 text-sm font-medium">
                    {COMPONENT_LABELS[component.key]}
                    {override ? (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Badge variant="outline" className="border-indigo-600/40 text-indigo-700 dark:text-indigo-400">
                            Overridden
                          </Badge>
                        </TooltipTrigger>
                        <TooltipContent className="max-w-72">
                          {override.persona} on {formatUtc(override.at)}: {override.reason}
                          {override.clamped ? ` The value was clamped to ${component.max} after the component max changed.` : ""}
                        </TooltipContent>
                      </Tooltip>
                    ) : null}
                  </span>
                  <span className="font-mono text-sm">
                    {override ? (
                      <span className="mr-1.5 text-xs text-muted-foreground line-through" aria-label={`Computed ${component.score}`}>
                        {component.score}
                      </span>
                    ) : null}
                    {shown}
                    <span className="text-muted-foreground"> / {component.max}</span>
                  </span>
                </div>
                <Progress
                  value={percent}
                  className="h-1"
                  indicatorClassName={TONE_BAR[toneForPercent(percent)]}
                  aria-label={`${COMPONENT_LABELS[component.key]} ${shown} of ${component.max}`}
                />
              </div>
            </AccordionTrigger>
            <AccordionContent className="px-3">
              {overridable ? (
                <div className="border-t border-border">
                  <OverrideControls
                    sessionId={overridable.sessionId}
                    component={component.key}
                    computed={component.score}
                    max={component.max}
                    override={override}
                  />
                  {override ? (
                    <p className="pb-2 text-xs text-muted-foreground">
                      Reason: {override.reason}
                    </p>
                  ) : null}
                </div>
              ) : null}
              <ul className="divide-y divide-border border-t border-border">
                {component.criteria.map((criterion) => (
                  <li key={criterion.label} className="flex flex-col gap-1 py-2">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-sm">{criterion.label}</span>
                      <span className="font-mono text-xs text-muted-foreground">
                        {criterion.points} / {criterion.max}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">{criterion.evidence}</p>
                  </li>
                ))}
              </ul>
            </AccordionContent>
          </AccordionItem>
        );
      })}
    </Accordion>
  );
}
