import { Progress } from "@/components/ui/progress";
import { TONE_BAR, percentOf, toneForPercent } from "@/lib/scoring/display";

/** A 4px horizontal meter of `value` out of `max`, tinted pass, warn or fail by percentage. */
export function MeterBar({ value, max, label }: { value: number; max: number; label: string }) {
  const percent = percentOf(value, max);
  return (
    <Progress
      value={percent}
      className="h-1"
      indicatorClassName={TONE_BAR[toneForPercent(percent)]}
      aria-label={label}
    />
  );
}
