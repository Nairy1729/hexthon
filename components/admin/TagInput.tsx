"use client";

import { X } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

/** Free-text tags: Enter or comma adds, Backspace on an empty input removes the last. */
export function TagInput({
  value,
  onChange,
  max,
  id,
  placeholder,
}: {
  value: string[];
  onChange: (value: string[]) => void;
  max: number;
  id?: string;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState("");

  function commit() {
    const tag = draft.trim().replace(/,$/, "").trim();
    setDraft("");
    if (tag === "" || value.includes(tag) || value.length >= max) return;
    onChange([...value, tag]);
  }

  return (
    <div className="flex min-h-8 flex-wrap items-center gap-1 rounded-lg border border-input px-1.5 py-1 focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
      {value.map((tag) => (
        <Badge key={tag} variant="secondary" className="gap-1 font-mono">
          {tag}
          <button
            type="button"
            aria-label={`Remove ${tag}`}
            className="rounded-sm hover:text-foreground"
            onClick={() => onChange(value.filter((item) => item !== tag))}
          >
            <X />
          </button>
        </Badge>
      ))}
      <Input
        id={id}
        value={draft}
        disabled={value.length >= max}
        placeholder={value.length >= max ? `${max} of ${max} added` : (placeholder ?? "Type a keyword, press Enter")}
        className="h-6 min-w-32 flex-1 border-0 px-1 font-mono text-xs shadow-none focus-visible:ring-0"
        onChange={(event) => {
          if (event.target.value.endsWith(",")) {
            setDraft(event.target.value);
            commit();
          } else {
            setDraft(event.target.value);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit();
          } else if (event.key === "Backspace" && draft === "" && value.length > 0) {
            onChange(value.slice(0, -1));
          }
        }}
        onBlur={commit}
      />
    </div>
  );
}
