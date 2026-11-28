/**
 * Deterministic DOM ids for the editor's tabs and panels. Radix derives them from React's
 * useId, which follows the position in the React tree; the lazy tab chunks shift that
 * position between the server render and hydration. An id built from the challenge slug,
 * the group and the tab value is the same on both sides.
 */
function idBase(scope: string, value: string): string {
  return `${scope}-${value}`.toLowerCase().replace(/[^a-z0-9_-]/g, "-");
}

export function tabScope(group: string, slug: string | null | undefined): string {
  return `${group}-${slug ?? "new"}`;
}

/** Spread on a TabsTrigger; overrides the id and aria-controls Radix generates. */
export function triggerIds(scope: string, value: string) {
  const base = idBase(scope, value);
  return { id: `${base}-trigger`, "aria-controls": `${base}-panel` } as const;
}

/** Spread on a TabsContent; overrides the id and aria-labelledby Radix generates. */
export function panelIds(scope: string, value: string) {
  const base = idBase(scope, value);
  return { id: `${base}-panel`, "aria-labelledby": `${base}-trigger` } as const;
}
