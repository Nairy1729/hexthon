"use client";

import Editor, { type OnMount } from "@monaco-editor/react";
import { defineVerdictThemes, monacoThemeFor } from "@/lib/design/monaco";
import { useTheme } from "next-themes";
import { Skeleton } from "@/components/ui/skeleton";
import { BASE_EDITOR_OPTIONS, monoFontFamily } from "./monaco-setup";

/** The candidate's final code in a read-only Monaco, for the closed-session view. */
export function ReadOnlyCode({
  code,
  language,
}: {
  code: string;
  language: "python" | "javascript";
}) {
  const { resolvedTheme } = useTheme();

  const handleMount: OnMount = (editor, monaco) => {
    editor.updateOptions({ fontFamily: monoFontFamily() });
    void document.fonts.ready.then(() => monaco.editor.remeasureFonts());
  };

  return (
    <Editor
      height="100%"
      path={`final.${language === "python" ? "py" : "js"}`}
      language={language}
      theme={monacoThemeFor(resolvedTheme)}
      beforeMount={defineVerdictThemes}
      value={code}
      onMount={handleMount}
      loading={<Skeleton className="h-full w-full rounded-none" />}
      options={{
        ...BASE_EDITOR_OPTIONS,
        readOnly: true,
        ariaLabel: `Submitted ${language} code, read only`,
        domReadOnly: true,
        tabSize: language === "python" ? 4 : 2,
        renderLineHighlight: "none",
      }}
    />
  );
}
