export type PreviewTone = "acceptable" | "skipped" | "last_resort";

export type PreviewVerdict = {
  tone: PreviewTone;
  label: string;
};

/** What the injector will do with a template that breaks `failed` of `total` tests. */
export function previewVerdict(input: { applied: boolean; failed: number; total: number }): PreviewVerdict {
  const { applied, failed, total } = input;
  if (!applied) return { tone: "skipped", label: "does not apply to the reference — will be skipped" };
  if (failed === 0) return { tone: "skipped", label: "breaks 0 — will be skipped" };
  if (failed >= total) return { tone: "last_resort", label: "breaks all — last resort only" };
  return { tone: "acceptable", label: `breaks ${failed} of ${total} — acceptable` };
}
