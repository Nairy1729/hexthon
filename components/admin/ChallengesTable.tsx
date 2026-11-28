"use client";

import { AlertTriangle, Copy, Loader2, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { duplicateChallengeAction, setPublishedAction } from "@/app/actions/admin";
import { RelativeTime } from "@/components/shell/RelativeTime";
import type { AdminChallengeRow } from "@/lib/admin/queries";
import type { ChecklistItem } from "@/lib/admin/publishChecklist";

const DIFFICULTY_LABEL = { easy: "Easy", medium: "Medium", hard: "Hard" } as const;
const CHECKLIST_VARIANT = { complete: "pass", stale: "warn", failing: "fail" } as const;
const CHECKLIST_TITLE = {
  complete: "Every publish check passes",
  stale: "Only re-runnable checks are out of date; publishing re-runs them",
  failing: "At least one publish check fails",
} as const;

function Failures({ id, items, onDismiss }: { id: string; items: ChecklistItem[]; onDismiss: () => void }) {
  return (
    <Alert variant="destructive" className="my-1">
      <AlertTriangle />
      <AlertTitle>
        Not published: {items.length} {items.length === 1 ? "check fails" : "checks fail"}
      </AlertTitle>
      <AlertDescription>
        <ul className="mt-1 flex flex-col gap-1">
          {items.map((item) => (
            <li key={item.key} className="flex flex-wrap items-baseline gap-x-2">
              <span>{item.detail}</span>
              <Link
                href={`/admin/challenges/${id}/edit?tab=${item.tab}`}
                className="text-xs underline underline-offset-2"
              >
                Fix
              </Link>
            </li>
          ))}
        </ul>
        <Button type="button" size="sm" variant="outline" className="mt-2" onClick={onDismiss}>
          Dismiss
        </Button>
      </AlertDescription>
    </Alert>
  );
}

export function ChallengesTable({ initialRows }: { initialRows: AdminChallengeRow[] }) {
  const router = useRouter();
  const [rows, setRows] = useState(initialRows);
  const [busy, setBusy] = useState<string | null>(null);
  const [failures, setFailures] = useState<Record<string, ChecklistItem[]>>({});
  const [, startTransition] = useTransition();

  function setPublished(row: AdminChallengeRow, next: boolean) {
    // Optimistic: flip now, put it back if the server refuses.
    setRows((current) => current.map((item) => (item.id === row.id ? { ...item, isPublished: next } : item)));
    setBusy(row.id);
    setFailures((current) => ({ ...current, [row.id]: [] }));
    startTransition(async () => {
      try {
        const result = await setPublishedAction(row.id, next);
        if (result.ok) {
          toast.success(next ? `Published ${row.title}` : `Unpublished ${row.title}`);
          router.refresh();
          return;
        }
        setRows((current) => current.map((item) => (item.id === row.id ? { ...item, isPublished: row.isPublished } : item)));
        if (result.error === "checklist_failed") {
          setFailures((current) => ({ ...current, [row.id]: result.checklist.failing }));
        } else {
          toast.error(result.error === "forbidden" ? "Only the admin persona can publish." : "The challenge no longer exists. Reload the list.");
        }
      } catch {
        setRows((current) => current.map((item) => (item.id === row.id ? { ...item, isPublished: row.isPublished } : item)));
        toast.error(`Could not ${next ? "publish" : "unpublish"} ${row.title}. Check the connection and try again.`);
      } finally {
        setBusy(null);
      }
    });
  }

  async function duplicate(row: AdminChallengeRow) {
    setBusy(`dup:${row.id}`);
    try {
      const result = await duplicateChallengeAction(row.id);
      if (result.ok) {
        toast.success(`Created ${result.slug}, unpublished`);
        router.push(`/admin/challenges/${result.id}/edit`);
        return;
      }
      toast.error(result.error === "forbidden" ? "Only the admin persona can duplicate." : `Could not duplicate ${row.title}.`);
    } catch {
      toast.error(`Could not duplicate ${row.title}. Check the connection and try again.`);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-3 px-4 py-4">
      <div className="flex items-center justify-between gap-2">
        <p className="font-mono text-xs text-muted-foreground">
          {rows.length} {rows.length === 1 ? "challenge" : "challenges"} ·{" "}
          {rows.filter((row) => row.isPublished).length} published
        </p>
        <Button asChild size="sm">
          <Link href="/admin/challenges/new">
            <Plus />
            New challenge
          </Link>
        </Button>
      </div>

      {rows.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-border p-4">
          <div>
            <p className="text-sm font-medium">0 challenges</p>
            <p className="text-sm text-muted-foreground">
              Candidates see nothing until a challenge has a statement, 3 public and 3 hidden tests, a verified reference, and a bug template.
            </p>
          </div>
          <Button asChild size="sm">
            <Link href="/admin/challenges/new">Create your first challenge</Link>
          </Button>
        </div>
      ) : (
        <div className="rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Title</TableHead>
                <TableHead>Slug</TableHead>
                <TableHead>Difficulty</TableHead>
                <TableHead>Languages</TableHead>
                <TableHead className="text-right">Time</TableHead>
                <TableHead className="text-right">Tokens</TableHead>
                <TableHead className="text-right">Tests</TableHead>
                <TableHead>Bug templates</TableHead>
                <TableHead className="text-right">Sessions</TableHead>
                <TableHead>Checklist</TableHead>
                <TableHead>Published</TableHead>
                <TableHead>Updated</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.flatMap((row) => {
                const rowFailures = failures[row.id] ?? [];
                const main = (
                  <TableRow key={row.id}>
                    <TableCell className="font-medium">
                      <Link href={`/admin/challenges/${row.id}/edit`} className="hover:underline">
                        {row.title}
                      </Link>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{row.slug}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{DIFFICULTY_LABEL[row.difficulty]}</Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{row.languages.join(", ")}</TableCell>
                    <TableCell className="text-right font-mono text-xs">{row.timeLimitMin} min</TableCell>
                    <TableCell className="text-right font-mono text-xs">{row.tokenBudget.toLocaleString("en-US")}</TableCell>
                    <TableCell className="text-right font-mono text-xs">
                      {row.publicTests} / {row.hiddenTests}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      py {row.templates.python} · js {row.templates.javascript}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs">{row.sessions}</TableCell>
                    <TableCell>
                      <Badge
                        variant={CHECKLIST_VARIANT[row.checklist.state]}
                        title={CHECKLIST_TITLE[row.checklist.state]}
                      >
                        {row.checklist.passed}/{row.checklist.total}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Switch
                          checked={row.isPublished}
                          disabled={busy === row.id}
                          aria-label={`${row.isPublished ? "Unpublish" : "Publish"} ${row.title}`}
                          onCheckedChange={(next) => setPublished(row, next)}
                        />
                        {busy === row.id ? (
                          <Loader2 className="size-3 animate-spin text-muted-foreground" aria-label="Checking" />
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      <RelativeTime iso={row.updatedAt} />
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button asChild size="sm" variant="ghost">
                          <Link href={`/admin/challenges/${row.id}/edit`}>
                            <Pencil />
                            Edit
                          </Link>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={busy === `dup:${row.id}`}
                          onClick={() => void duplicate(row)}
                        >
                          {busy === `dup:${row.id}` ? <Loader2 className="animate-spin" /> : <Copy />}
                          Duplicate
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
                if (rowFailures.length === 0) return [main];
                return [
                  main,
                  <TableRow key={`${row.id}-failures`} className="hover:bg-transparent">
                    <TableCell colSpan={13} className="whitespace-normal">
                      <Failures
                        id={row.id}
                        items={rowFailures}
                        onDismiss={() => setFailures((current) => ({ ...current, [row.id]: [] }))}
                      />
                    </TableCell>
                  </TableRow>,
                ];
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
