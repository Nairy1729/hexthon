"use client";

import Editor from "@monaco-editor/react";
import { defineVerdictThemes, monacoThemeFor } from "@/lib/design/monaco";
import { useTheme } from "next-themes";
import { useRef } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { BASE_EDITOR_OPTIONS, monoFontFamily } from "@/components/workspace/monaco-setup";

/** Monaco with the workspace settings, for reference solutions. */
export function CodeEditor({
  value,
  language,
  onChange,
  height = 360,
  label,
}: {
  value: string;
  language: "python" | "javascript";
  onChange: (value: string) => void;
  height?: number;
  label: string;
}) {
  const { resolvedTheme } = useTheme();
  const ready = useRef(false);
  return (
    <div className="overflow-hidden rounded-lg border border-border" style={{ height }} role="group" aria-label={label}>
      <Editor
        height="100%"
        path={`reference.${language === "python" ? "py" : "js"}`}
        language={language}
        theme={monacoThemeFor(resolvedTheme)}
      beforeMount={defineVerdictThemes}
        value={value}
        onChange={(next) => onChange(next ?? "")}
        onMount={(editor, monaco) => {
          if (ready.current) return;
          ready.current = true;
          editor.updateOptions({ fontFamily: monoFontFamily() });
          void document.fonts.ready.then(() => monaco.editor.remeasureFonts());
        }}
        loading={<Skeleton className="h-full w-full rounded-none" />}
        options={{ ...BASE_EDITOR_OPTIONS, ariaLabel: label, tabSize: language === "python" ? 4 : 2, renderLineHighlight: "line" }}
      />
    </div>
  );
}
