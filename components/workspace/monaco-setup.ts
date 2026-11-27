"use client";

import { loader } from "@monaco-editor/react";

// Served from /public/monaco (copied by scripts/copy-monaco.mjs) so the editor
// works offline and does not depend on a CDN.
loader.config({ paths: { vs: "/monaco/vs" } });

export function monoFontFamily(): string {
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue("--font-geist-mono")
    .trim();
  return raw ? `${raw}, monospace` : "var(--font-geist-mono), 'Geist Mono', monospace";
}

/** Font and layout shared by the editor, the diff viewer, and the read-only view. */
export const BASE_EDITOR_OPTIONS = {
  fontSize: 13,
  fontFamily: "var(--font-geist-mono), 'Geist Mono', monospace",
  minimap: { enabled: false },
  automaticLayout: true,
  scrollBeyondLastLine: false,
  padding: { top: 8, bottom: 8 },
} as const;
