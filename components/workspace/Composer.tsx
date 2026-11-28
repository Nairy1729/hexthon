"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Loader2, Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { recordHintAcceptedAction } from "@/app/actions/tokens";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { AnalyzeInput, Hint, HintCode } from "@/lib/tokens/hints";
import { estimateLine } from "@/lib/tokens/meter";
import { HintCards } from "./HintCards";
import { PromptStrengthMeter } from "./PromptStrengthMeter";
import { sound } from "@/lib/audio/sound";
import { estimateKey, fetchContextEstimate } from "./useTokenStats";
import { useWorkspaceStore } from "./workspace-store";

const MIN_HEIGHT_REM = 3.5; // 2 rows
const MAX_HEIGHT_REM = 11; // 8 rows
const ANALYZE_DEBOUNCE_MS = 400;

/** What the composer needs to judge a prompt before it is sent. */
export type HintContext = Pick<
  AnalyzeInput,
  "statementMd" | "phase" | "priorPrompts" | "lastRunSummary"
>;

/** A hint that was on screen when the prompt was sent. */
export type SentHint = {
  code: HintCode;
  severity: "info" | "warn";
  estimatedWaste: number;
  accepted: boolean;
};

export function Composer({
  sessionId,
  disabled,
  loading,
  placeholder,
  hintContext,
  onSend,
}: {
  sessionId: string;
  disabled: boolean;
  loading: boolean;
  placeholder: string;
  hintContext: HintContext;
  onSend: (prompt: string, hints: SentHint[]) => void;
}) {
  const code = useWorkspaceStore((state) => state.code);
  const [text, setText] = useState("");
  const [tokens, setTokens] = useState<number | null>(null);
  const [hints, setHints] = useState<Hint[]>([]);
  const [trimming, setTrimming] = useState<HintCode | null>(null);
  const [trimError, setTrimError] = useState<string | null>(null);
  const shown = useRef<Map<HintCode, SentHint>>(new Map());
  const ref = useRef<HTMLTextAreaElement>(null);
  const contextRef = useRef(hintContext);
  contextRef.current = hintContext;

  // Grow with the content, between 2 and 8 rows.
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.style.height = "auto";
    const max = MAX_HEIGHT_REM * 16;
    element.style.height = `${Math.min(element.scrollHeight, max)}px`;
    element.style.overflowY = element.scrollHeight > max ? "auto" : "hidden";
  }, [text]);

  // The tokenizer ships a large rank table, so it loads on first use. Counting
  // and hints run together, 400 ms after the last keystroke.
  useEffect(() => {
    if (text.trim() === "") {
      setTokens(null);
      setHints([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void Promise.all([import("@/lib/tokens/estimate"), import("@/lib/tokens/hints")]).then(
        ([estimate, hintsModule]) => {
          if (cancelled) return;
          setTokens(estimate.countTokens(text));
          const found = hintsModule.analyzePrompt({
            prompt: text,
            currentCode: code,
            ...contextRef.current,
          });
          for (const hint of found) {
            const seen = shown.current.get(hint.code);
            shown.current.set(hint.code, {
              code: hint.code,
              severity: hint.severity,
              estimatedWaste: Math.max(seen?.estimatedWaste ?? 0, hint.estimatedWaste),
              accepted: seen?.accepted ?? false,
            });
          }
          setHints(found);
        },
      );
    }, ANALYZE_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [text, code]);

  const estimate = useQuery({
    queryKey: estimateKey(sessionId, tokens ?? 0),
    queryFn: () => fetchContextEstimate(sessionId, tokens ?? 0),
    enabled: tokens !== null,
    placeholderData: keepPreviousData,
    retry: false,
  });

  const canSend = !disabled && !loading && text.trim().length > 0;

  const submit = () => {
    if (!canSend) return;
    sound.promptSend();
    onSend(text.trim(), Array.from(shown.current.values()));
    shown.current = new Map();
    setText("");
    setHints([]);
    setTrimError(null);
  };

  const trim = async (hint: Hint) => {
    if (!hint.fix) return;
    const removed = hint.fix.removedTokens;
    setTrimError(null);
    setText(hint.fix.text);
    const seen = shown.current.get(hint.code);
    if (seen) shown.current.set(hint.code, { ...seen, accepted: true });
    setTrimming(hint.code);
    try {
      const result = await recordHintAcceptedAction({
        sessionId,
        code: hint.code,
        tokensTrimmed: removed,
      });
      if (!result.ok) {
        setTrimError(
          `Trimmed ${removed} tokens, but the choice was not logged (${result.error}).`,
        );
      }
    } catch {
      setTrimError(`Trimmed ${removed} tokens, but the choice was not logged. Check your connection.`);
    } finally {
      setTrimming(null);
    }
  };

  return (
    <div className="flex flex-col gap-1.5 border-t border-border p-3">
      <HintCards
        hints={hints}
        trimming={trimming}
        trimError={trimError}
        onTrim={(hint) => void trim(hint)}
      />
      <PromptStrengthMeter text={text} tokens={tokens} />
      <Textarea
        ref={ref}
        rows={2}
        value={text}
        disabled={disabled || loading}
        placeholder={placeholder}
        aria-label="Prompt"
        data-composer
        className="resize-none rounded-xl border border-border/80 bg-background/80 text-sm shadow-2xs backdrop-blur-xs transition-colors focus-visible:border-primary/50 focus-visible:ring-2 focus-visible:ring-primary/20"
        style={{
          minHeight: `${MIN_HEIGHT_REM}rem`,
          maxHeight: `${MAX_HEIGHT_REM}rem`,
        }}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            submit();
          }
        }}
      />
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate font-mono text-xs text-muted-foreground">
          {estimateLine(tokens, estimate.data ?? null)}
        </span>
        <Button
          type="button"
          size="sm"
          disabled={!canSend}
          onClick={submit}
          className="gap-1.5 gradient-accent font-medium text-primary-foreground shadow-xs transition-all hover:shadow-md active:scale-95 disabled:opacity-40"
        >
          {loading ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
          {loading ? "Generating" : "Send"}
          <span className="font-mono text-[10px] opacity-75 border-l border-white/25 pl-1">Ctrl+Enter</span>
        </Button>
      </div>
    </div>
  );
}
