"use client";

import { Check, Copy, Link2, Loader2, Printer, Play } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { createShareLinkAction, revokeShareLinkAction } from "@/app/actions/share";
import { ExportButton } from "@/components/evaluator/ExportButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatUtc } from "@/lib/scoring/display";

function ShareControl({ sessionId, initialActive, initialExpiresAt }: { sessionId: string; initialActive: boolean; initialExpiresAt: string | null }) {
  const [active, setActive] = useState(initialActive);
  const [expiresAt, setExpiresAt] = useState(initialExpiresAt);
  const [url, setUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const create = () =>
    startTransition(async () => {
      setError(null);
      const result = await createShareLinkAction(sessionId);
      if (result.ok) {
        setActive(true);
        setUrl(result.url);
        setExpiresAt(result.expiresAt);
        setCopied(false);
      } else {
        setError(result.error === "not_scored" ? "This session has no completed scorecard to share." : `Could not create the link (${result.error}).`);
      }
    });

  const revoke = () =>
    startTransition(async () => {
      setError(null);
      const result = await revokeShareLinkAction(sessionId);
      if (result.ok) {
        setActive(false);
        setUrl(null);
        setExpiresAt(null);
      } else {
        setError(`Could not revoke the link (${result.error}).`);
      }
    });

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" size="sm" variant="outline">
          <Link2 />
          {active ? "Share link active" : "Create share link"}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96">
        <div className="flex flex-col gap-3">
          <p className="text-sm">
            The link shows the candidate view of this scorecard: no hidden test names, defect, integrity log or
            transcript. It works without signing in and expires 7 days after it is created.
          </p>
          {active && expiresAt ? (
            <p className="font-mono text-xs text-muted-foreground">Expires {formatUtc(expiresAt)}</p>
          ) : null}
          {url ? (
            <div className="flex gap-2">
              <Input readOnly value={url} aria-label="Share link" className="font-mono text-xs" onFocus={(event) => event.currentTarget.select()} />
              <Button
                type="button"
                size="icon"
                variant="outline"
                aria-label="Copy link"
                onClick={async () => {
                  await navigator.clipboard.writeText(url);
                  setCopied(true);
                }}
              >
                {copied ? <Check /> : <Copy />}
              </Button>
            </div>
          ) : active ? (
            <p className="text-xs text-muted-foreground">
              The address is shown once, when it is created. Create a new link to see an address again; that replaces this one.
            </p>
          ) : null}
          {error ? <p className="text-xs text-fail">{error}</p> : null}
          <div className="flex gap-2">
            <Button type="button" size="sm" disabled={pending} onClick={create}>
              {pending ? <Loader2 className="animate-spin" /> : null}
              {active ? "Replace link" : "Create share link"}
            </Button>
            {active ? (
              <Button type="button" size="sm" variant="outline" disabled={pending} onClick={revoke}>
                Revoke
              </Button>
            ) : null}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Replay, print, share and export for a scorecard. The evaluator sees all four; a candidate or a share link only prints. */
export function ScorecardActions({
  sessionId,
  evaluator,
  share,
}: {
  sessionId: string;
  evaluator: boolean;
  share?: { active: boolean; expiresAt: string | null };
}) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2 print:hidden">
      {evaluator ? (
        <Button asChild size="sm" variant="outline">
          <Link href={`/evaluator/sessions/${sessionId}/replay`}>
            <Play />
            Replay
          </Link>
        </Button>
      ) : null}
      <Button type="button" size="sm" variant="outline" onClick={() => window.print()}>
        <Printer />
        Print / Save PDF
      </Button>
      {evaluator ? (
        <>
          <ShareControl sessionId={sessionId} initialActive={share?.active ?? false} initialExpiresAt={share?.expiresAt ?? null} />
          <ExportButton url={`/api/export/sessions.xlsx?ids=${sessionId}`} label="Export .xlsx" />
        </>
      ) : null}
    </div>
  );
}
