import type * as Monaco from "monaco-editor";
import { LEDGER, MONACO_THEME, withAlpha, type LedgerMode } from "./tokens";

function theme(mode: LedgerMode): Monaco.editor.IStandaloneThemeData {
  const c = LEDGER[mode];
  return {
    base: mode === "dark" ? "vs-dark" : "vs",
    inherit: true,
    rules: [
      { token: "comment", foreground: c.inkMuted.slice(1), fontStyle: "italic" },
      { token: "keyword", foreground: c.accent.slice(1) },
      { token: "string", foreground: c.pass.slice(1) },
      { token: "number", foreground: c.warnInk.slice(1) },
    ],
    colors: {
      "editor.background": c.surface,
      "editor.foreground": c.ink,
      "editorLineNumber.foreground": c.inkMuted,
      "editorLineNumber.activeForeground": c.ink,
      "editor.lineHighlightBackground": withAlpha(c.border, 0.4),
      "editor.selectionBackground": withAlpha(c.accent, 0.25),
      "editorCursor.foreground": c.accent,
      "editorIndentGuide.background1": c.border,
      "editorWidget.background": c.surface,
      "editorWidget.border": c.border,
      "editorGutter.background": c.surface,
      "scrollbarSlider.background": withAlpha(c.inkMuted, 0.25),
      // DiffEditor: additions read as pass, removals as fail.
      "diffEditor.insertedTextBackground": withAlpha(c.pass, 0.18),
      "diffEditor.insertedLineBackground": withAlpha(c.pass, 0.1),
      "diffEditor.removedTextBackground": withAlpha(c.fail, 0.18),
      "diffEditor.removedLineBackground": withAlpha(c.fail, 0.1),
      "diffEditor.border": c.border,
    },
  };
}

/** Registers `verdict-light` and `verdict-dark`. Safe to call on every editor mount. */
export function defineVerdictThemes(monaco: typeof Monaco): void {
  monaco.editor.defineTheme(MONACO_THEME.light, theme("light"));
  monaco.editor.defineTheme(MONACO_THEME.dark, theme("dark"));
}

export function monacoThemeFor(resolvedTheme: string | undefined): string {
  return resolvedTheme === "dark" ? MONACO_THEME.dark : MONACO_THEME.light;
}
