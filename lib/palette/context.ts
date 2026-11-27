import type { Persona } from "@/lib/persona";

export type PaletteContext = {
  /** The page the palette opened on. */
  kind: "workspace" | "scorecard" | "other";
  sessionId: string | null;
};

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

export function contextFor(pathname: string): PaletteContext {
  const workspace = new RegExp(`^/candidate/session/(${UUID})/?$`, "i").exec(pathname);
  if (workspace) return { kind: "workspace", sessionId: workspace[1] ?? null };
  const scorecard = new RegExp(`^/(?:evaluator/sessions|candidate/session)/(${UUID})(?:/scorecard)?/?$`, "i").exec(pathname);
  if (scorecard) return { kind: "scorecard", sessionId: scorecard[1] ?? null };
  return { kind: "other", sessionId: null };
}

export type NavTarget = { label: string; href: string; personas: readonly Persona[] };

export const NAVIGATE: readonly NavTarget[] = [
  { label: "Landing", href: "/", personas: ["admin", "candidate", "evaluator"] },
  { label: "Candidate challenges", href: "/candidate", personas: ["admin", "candidate"] },
  { label: "Evaluator candidates", href: "/evaluator", personas: ["admin", "evaluator"] },
  { label: "Admin challenges", href: "/admin/challenges", personas: ["admin"] },
  { label: "New challenge", href: "/admin/challenges/new", personas: ["admin"] },
  { label: "Scoring rules", href: "/docs/scoring", personas: ["admin", "candidate", "evaluator"] },
];

export const SHORTCUTS: ReadonlyArray<{ keys: string; label: string }> = [
  { keys: "Ctrl+K", label: "Open the command palette (Cmd+K on macOS)" },
  { keys: "Ctrl+Enter", label: "Run tests in the editor, or send the prompt in the composer" },
  { keys: "Ctrl+H", label: "Open or close the history drawer" },
  { keys: "Ctrl+S", label: "Save the challenge in the admin editor" },
  { keys: "Left / Right", label: "Step between events in a session replay" },
  { keys: "Esc", label: "Close a dialog, sheet, popover or this palette" },
];
