import type { SaveSuccess } from "@/lib/admin/mutations";
import type { AdminChallengeDetail } from "@/lib/admin/queries";
import type { EditorTab } from "@/lib/admin/publishChecklist";
import type { AdminLanguage } from "@/lib/admin/schemas";
import type { PreviewResult, VerifyResult } from "@/lib/admin/verify";

export const EDITOR_TABS: ReadonlyArray<{ id: EditorTab; label: string }> = [
  { id: "details", label: "Details" },
  { id: "tests", label: "Tests" },
  { id: "reference", label: "Reference solutions" },
  { id: "bugs", label: "Bug catalog" },
  { id: "rubric", label: "Rubric" },
];

export function isEditorTab(value: string | undefined | null): value is EditorTab {
  return EDITOR_TABS.some((tab) => tab.id === value);
}

/** Saves one tab; resolves true when the server accepted the values. */
export type SaveHandler = () => Promise<boolean>;

/** What every tab receives from the editor shell. */
export type TabProps = {
  /** Null until the first save of a new challenge creates the draft. */
  challengeId: string | null;
  challenge: AdminChallengeDetail | null;
  /** Called with the server's answer after a successful save. */
  onSaved: (result: SaveSuccess) => void | Promise<void>;
  /** Called after verify or preview wrote results, so the shell refreshes the checklist. */
  onRefresh: () => void;
  onDirtyChange: (dirty: boolean) => void;
  registerSave: (handler: SaveHandler | null) => void;
  shared: EditorShared;
};

/**
 * Results of verify and preview runs. They live in the editor shell, not in
 * a tab, because a save remounts the Tests and Bug catalog tabs to pick up
 * the ids the server assigned.
 */
export type EditorShared = {
  verifyResults: Partial<Record<AdminLanguage, VerifyResult>>;
  setVerifyResult: (language: AdminLanguage, result: VerifyResult) => void;
  previews: Record<string, PreviewResult>;
  setPreview: (templateId: string, result: PreviewResult) => void;
  /** Key of the verify or preview run in flight, e.g. `verify:python`, or null. */
  busy: string | null;
  setBusy: (key: string | null) => void;
};
