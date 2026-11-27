import { cn } from "@/lib/utils";

/** Fades in with the route template, 40ms after it. */
export function StaggerItem({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("ledger-enter ledger-enter-delayed", className)}>{children}</div>;
}
