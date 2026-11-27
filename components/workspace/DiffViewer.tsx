"use client";

import { DiffEditor, type DiffOnMount } from "@monaco-editor/react";
import { defineVerdictThemes, monacoThemeFor } from "@/lib/design/monaco";
import { useTheme } from "next-themes";
import { Skeleton } from "@/components/ui/skeleton";
import { BASE_EDITOR_OPTIONS, monoFontFamily } from "./monaco-setup";

/**
 * Read-only diff of two code revisions. Side by side when `sideBySide` is
 * true, inline otherwise. Same font settings as the main editor.
 */
export function DiffViewer({
  original,
  modified,
  language,
  sideBySide,
}: {
  original: string;
  modified: string;
  language: "python" | "javascript";
  sideBySide: boolean;
}) {
  const { resolvedTheme } = useTheme();

  const handleMount: DiffOnMount = (editor, monaco) => {
    editor.updateOptions({ fontFamily: monoFontFamily() });
    editor.getOriginalEditor().updateOptions({ ariaLabel: "Earlier revision" });
    editor.getModifiedEditor().updateOptions({ ariaLabel: "Later revision" });
    void document.fonts.ready.then(() => monaco.editor.remeasureFonts());
  };

  return (
    <DiffEditor
      height="100%"
      language={language}
      theme={monacoThemeFor(resolvedTheme)}
      beforeMount={defineVerdictThemes}
      original={original}
      modified={modified}
      onMount={handleMount}
      loading={<Skeleton className="h-full w-full rounded-none" />}
      options={{
        ...BASE_EDITOR_OPTIONS,
        readOnly: true,
        ariaLabel: "Code revision diff",
        originalAriaLabel: "Earlier revision",
        modifiedAriaLabel: "Later revision",
        originalEditable: false,
        renderSideBySide: sideBySide,
        renderOverviewRuler: false,
      }}
    />
  );
}
