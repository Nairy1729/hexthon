"use client";

import Editor, { type OnMount } from "@monaco-editor/react";
import { defineVerdictThemes, monacoThemeFor } from "@/lib/design/monaco";
import { useRef } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { BASE_EDITOR_OPTIONS, monoFontFamily } from "./monaco-setup";

export function MonacoEditor({
  value,
  language,
  dark,
  onChange,
  onPaste,
  onRun,
  onOpenHistory,
}: {
  value: string;
  language: "python" | "javascript";
  dark: boolean;
  onChange: (value: string) => void;
  onPaste: (chars: number) => void;
  onRun: () => void;
  onOpenHistory: () => void;
}) {
  const onPasteRef = useRef(onPaste);
  onPasteRef.current = onPaste;
  const onRunRef = useRef(onRun);
  onRunRef.current = onRun;
  const onOpenHistoryRef = useRef(onOpenHistory);
  onOpenHistoryRef.current = onOpenHistory;

  const handleMount: OnMount = (editor, monaco) => {
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      onRunRef.current();
    });
    // Replaces Monaco's own Ctrl/Cmd+H (find and replace).
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyH, () => {
      onOpenHistoryRef.current();
    });
    editor.updateOptions({ fontFamily: monoFontFamily() });
    void document.fonts.ready.then(() => monaco.editor.remeasureFonts());
    editor.onDidPaste((event) => {
      const pasted = editor.getModel()?.getValueInRange(event.range) ?? "";
      onPasteRef.current(pasted.length);
    });
  };

  return (
    <Editor
      height="100%"
      path={language === "python" ? "solution.py" : "solution.js"}
      language={language}
      theme={monacoThemeFor(dark ? "dark" : "light")}
      beforeMount={defineVerdictThemes}
      value={value}
      onChange={(next) => onChange(next ?? "")}
      onMount={handleMount}
      loading={<Skeleton className="h-full w-full rounded-none" />}
      options={{
        ...BASE_EDITOR_OPTIONS,
        ariaLabel: `${language} solution editor`,
        tabSize: language === "python" ? 4 : 2,
        renderLineHighlight: "line",
      }}
    />
  );
}
