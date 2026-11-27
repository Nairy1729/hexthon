import { structuredPatch } from "diff";
import {
  renderDiffCode,
  renderFullCode,
  renderNoChange,
} from "../context/format";
import { countTokens } from "../estimate";
import type { ContextDraft, Technique, TechniqueEnv } from "../types";

/** A diff covering more than 60% of the file is not worth sending. */
export const FULL_CODE_DIFF_RATIO = 0.6;
export const DIFF_CONTEXT_LINES = 3;

export type CodeDiff = {
  /** Unified diff hunks (headers and lines), empty when the code is unchanged. */
  text: string;
  /** Lines inside the hunks, context included. */
  hunkLines: number;
  changedLines: number;
};

export function diffCode(previous: string, current: string): CodeDiff {
  const patch = structuredPatch("code", "code", previous, current, "", "", {
    context: DIFF_CONTEXT_LINES,
  });
  const chunks: string[] = [];
  let hunkLines = 0;
  let changedLines = 0;
  for (const hunk of patch.hunks) {
    chunks.push(
      [
        `@@ -${hunk.oldStart},${hunk.oldLines} +${hunk.newStart},${hunk.newLines} @@`,
        ...hunk.lines,
      ].join("\n"),
    );
    hunkLines += hunk.lines.length;
    changedLines += hunk.lines.filter((line) => /^[+-]/.test(line)).length;
  }
  return { text: chunks.join("\n"), hunkLines, changedLines };
}

/**
 * Sends only the changed regions of the editor code once the model has seen a
 * full copy. Falls back to the full code when nothing was sent before, when
 * the diff covers over 60% of the file, or when the diff is not smaller.
 *
 * Trade-off: with code_elision on, the earlier full copy is no longer in the
 * request, so the model sees a diff against code it cannot see. The context
 * block says so, and the current failing summary always accompanies it.
 */
export function apply(draft: ContextDraft, env: TechniqueEnv): ContextDraft {
  const code = env.currentCode;
  if (code.trim().length === 0) return { ...draft, codeBlock: undefined };
  const full = renderFullCode(code, env.language);
  if (env.lastCodeSent === null) {
    return { ...draft, codeBlock: full, notes: [...draft.notes, "full_code"] };
  }
  const diff = diffCode(env.lastCodeSent, code);
  if (diff.hunkLines === 0) {
    return {
      ...draft,
      codeBlock: renderNoChange(),
      techniques: [...draft.techniques, "diff_context"],
      notes: [...draft.notes, "diff_context: code unchanged since last request"],
    };
  }
  const totalLines = code.split(/\r?\n/).length;
  if (diff.hunkLines / totalLines > FULL_CODE_DIFF_RATIO) {
    return { ...draft, codeBlock: full, notes: [...draft.notes, "full_code"] };
  }
  const rendered = renderDiffCode(diff.text);
  if (countTokens(rendered) >= countTokens(full)) {
    return { ...draft, codeBlock: full, notes: [...draft.notes, "full_code"] };
  }
  return {
    ...draft,
    codeBlock: rendered,
    techniques: [...draft.techniques, "diff_context"],
    notes: [
      ...draft.notes,
      `diff_context: ${diff.changedLines} changed ${diff.changedLines === 1 ? "line" : "lines"} sent instead of ${totalLines}`,
    ],
  };
}

export const diffContext: Technique = { key: "diff_context", apply };
