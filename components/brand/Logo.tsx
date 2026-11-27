import { cn } from "@/lib/utils";

/** The Verdict mark on a 20x20 grid: a 2px rule, a short bar at its right end, a filled square below. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={cn("size-5", className)} fill="currentColor" aria-hidden="true">
      <rect x="2" y="7" width="16" height="2" />
      <rect x="16" y="3" width="2" height="6" />
      <rect x="2" y="12" width="6" height="6" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-foreground", className)}>
      <LogoMark />
      <span className="font-sans text-sm font-semibold" style={{ letterSpacing: "-0.02em" }}>
        Verdict
      </span>
    </span>
  );
}