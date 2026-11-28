/**
 * Remounts on every navigation: the route's content fades in and rises 4px in
 * 180ms (`.ledger-enter`, CSS only, so no animation library ships with every
 * route). `prefers-reduced-motion` switches it off.
 */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="ledger-enter">{children}</div>;
}
