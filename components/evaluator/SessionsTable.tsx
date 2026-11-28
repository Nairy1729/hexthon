"use client";

import {
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type RowSelectionState,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { recomputeScore } from "@/app/actions/scorecard";
import { RelativeTime } from "@/components/shell/RelativeTime";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PhasePill } from "@/components/workspace/PhasePill";
import { filtersToSearchParams, type EvaluatorFilters } from "@/lib/evaluator/filters";
import { integrityIsFlagged, integrityTotal, totalBand } from "@/lib/evaluator/stats";
import { effectiveTotal, isClosed, type DashboardRow } from "@/lib/evaluator/types";
import { formatUtc } from "@/lib/scoring/display";
import { cn } from "@/lib/utils";
import { ExportButton } from "./ExportButton";

const BAND_CLASS = {
  pass: "text-pass",
  warn: "text-warn-ink",
  fail: "text-fail",
} as const;

const PAGE_SIZE = 25;
const MAX_COMPARE = 3;

function Dot({ title }: { title: string }) {
  return <span className="inline-block size-1.5 rounded-full bg-info" title={title} aria-label={title} />;
}

function ScoreCell({ value, overridden }: { value: number | null; overridden?: boolean }) {
  if (value === null) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="inline-flex items-center gap-1">
      {value}
      {overridden ? <Dot title="Evaluator override applied" /> : null}
    </span>
  );
}

function IntegrityChip({ integrity }: { integrity: Record<string, number> }) {
  const total = integrityTotal(integrity);
  const flagged = integrityIsFlagged(integrity);
  const chip = (
    <Badge
      variant="outline"
      tabIndex={0}
      className={cn("font-mono", flagged ? "border-warn/40 bg-warn/10 text-warn-ink" : "text-muted-foreground")}
    >
      {total}
    </Badge>
  );
  return (
    <Tooltip>
      <TooltipTrigger asChild>{chip}</TooltipTrigger>
      <TooltipContent>
        {integrity.tab_blur ?? 0} tab blurs, {integrity.paste ?? 0} pastes
        {flagged ? ". Flagged at 5 blurs or 3 pastes." : ""}
      </TooltipContent>
    </Tooltip>
  );
}

function SortHeader({ label, column }: { label: string; column: { getIsSorted: () => false | "asc" | "desc"; toggleSorting: (desc?: boolean) => void } }) {
  const sorted = column.getIsSorted();
  const Icon = sorted === "asc" ? ArrowUp : sorted === "desc" ? ArrowDown : ArrowUpDown;
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1 hover:text-foreground"
      onClick={() => column.toggleSorting(sorted === "asc")}
      aria-label={`Sort by ${label}`}
    >
      {label}
      <Icon className={cn("size-3", sorted ? "text-foreground" : "text-muted-foreground")} />
    </button>
  );
}

function ScoreNow({ row }: { row: DashboardRow }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      type="button"
      size="xs"
      variant="outline"
      disabled={busy}
      onClick={async (event) => {
        event.stopPropagation();
        setBusy(true);
        try {
          const result = await recomputeScore(row.sessionId);
          if (result.ok) {
            toast.success(`Scored ${row.candidateName}`);
            router.refresh();
          } else {
            toast.error(result.error === "scoring_failed" ? `Scoring failed: ${result.message}` : "Only evaluators and admins can score a session.");
          }
        } catch {
          toast.error(`Scoring ${row.candidateName} did not finish. Try again.`);
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? <Loader2 className="animate-spin" /> : null}
      {busy ? "Scoring" : "Score"}
    </Button>
  );
}

function component(
  key: "promptQuality" | "promptImprovement" | "testCases" | "debugTestCases",
  header: string,
): ColumnDef<DashboardRow> {
  return {
    id: key,
    header: ({ column }) => <SortHeader label={header} column={column} />,
    accessorFn: (row) => row.components?.[key] ?? null,
    cell: ({ row }) => (
      <ScoreCell value={row.original.components?.[key] ?? null} overridden={row.original.overriddenComponents.includes(key)} />
    ),
    sortUndefined: "last",
    meta: { numeric: true },
  };
}

export function SessionsTable({ rows, filters }: { rows: DashboardRow[]; filters: EvaluatorFilters }) {
  const router = useRouter();
  const [sorting, setSorting] = useState<SortingState>([]);
  const [selection, setSelection] = useState<RowSelectionState>({});

  const columns = useMemo<ColumnDef<DashboardRow>[]>(
    () => [
      {
        id: "select",
        header: ({ table }) => (
          <Checkbox
            aria-label="Select all rows on this page"
            checked={table.getIsAllPageRowsSelected() ? true : table.getIsSomePageRowsSelected() ? "indeterminate" : false}
            onCheckedChange={(value) => table.toggleAllPageRowsSelected(value === true)}
            onClick={(event) => event.stopPropagation()}
          />
        ),
        cell: ({ row, table }) => (
          <Checkbox
            aria-label={`Select ${row.original.candidateName}`}
            disabled={!row.getIsSelected() && Object.keys(table.getState().rowSelection).length >= MAX_COMPARE}
            checked={row.getIsSelected()}
            onCheckedChange={(value) => row.toggleSelected(value === true)}
            onClick={(event) => event.stopPropagation()}
          />
        ),
        enableSorting: false,
      },
      {
        id: "candidate",
        header: ({ column }) => <SortHeader label="Candidate" column={column} />,
        accessorFn: (row) => row.candidateName,
        cell: ({ row }) => (
          <div className="flex min-w-0 flex-col">
            <span className="flex items-center gap-1.5 font-medium">
              {row.original.candidateName}
              {row.original.isSynthetic ? (
                <Badge variant="outline" className="text-muted-foreground">
                  synthetic
                </Badge>
              ) : null}
            </span>
            <span className="truncate font-mono text-xs text-muted-foreground">{row.original.candidateEmail}</span>
          </div>
        ),
      },
      {
        id: "challenge",
        header: ({ column }) => <SortHeader label="Challenge" column={column} />,
        accessorFn: (row) => row.challengeTitle,
        cell: ({ row }) => row.original.challengeTitle,
      },
      {
        id: "language",
        header: ({ column }) => <SortHeader label="Language" column={column} />,
        accessorFn: (row) => row.language,
        cell: ({ row }) => <span className="font-mono text-xs">{row.original.language}</span>,
      },
      {
        id: "phase",
        header: ({ column }) => <SortHeader label="Phase" column={column} />,
        accessorFn: (row) => row.phase,
        cell: ({ row }) => {
          const active = row.original.phase !== "not_started" && !isClosed(row.original.phase);
          return (
            <div className="flex items-center gap-2">
              <PhasePill phase={row.original.phase} />
              {active ? (
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <span className="size-1.5 rounded-full bg-pass" aria-hidden="true" />
                  in progress
                </span>
              ) : null}
            </div>
          );
        },
      },
      {
        id: "total",
        header: ({ column }) => <SortHeader label="Total" column={column} />,
        accessorFn: (row) => effectiveTotal(row),
        cell: ({ row }) => {
          const value = effectiveTotal(row.original);
          if (value === null) {
            return isClosed(row.original.phase) ? <ScoreNow row={row.original} /> : <span className="text-muted-foreground">—</span>;
          }
          return (
            <span className={cn("inline-flex items-center gap-1 font-semibold", BAND_CLASS[totalBand(value)])}>
              {value}
              {row.original.totalOverridden !== null ? <Dot title={`Overridden; computed total was ${row.original.total}`} /> : null}
            </span>
          );
        },
        sortUndefined: "last",
        meta: { numeric: true },
      },
      component("promptQuality", "PQ"),
      component("promptImprovement", "PI"),
      component("testCases", "TC"),
      component("debugTestCases", "DTC"),
      {
        id: "tokens",
        header: ({ column }) => <SortHeader label="Tokens" column={column} />,
        accessorFn: (row) => row.tokensUsed,
        cell: ({ row }) => (
          <span>
            {row.original.tokensUsed.toLocaleString("en-US")}
            <span className="text-muted-foreground"> / {row.original.tokenBudget.toLocaleString("en-US")}</span>
          </span>
        ),
        meta: { numeric: true },
      },
      {
        id: "savings",
        header: ({ column }) => <SortHeader label="Savings" column={column} />,
        accessorFn: (row) => row.savingsPct,
        cell: ({ row }) => (row.original.savingsPct === null ? <span className="text-muted-foreground">—</span> : `${row.original.savingsPct}%`),
        sortUndefined: "last",
        meta: { numeric: true },
      },
      {
        id: "defect",
        header: ({ column }) => <SortHeader label="Defect fixed" column={column} />,
        accessorFn: (row) => (row.defectFixed === null ? -1 : row.defectFixed ? 1 : 0),
        cell: ({ row }) =>
          row.original.defectFixed === null ? (
            <span className="text-muted-foreground">—</span>
          ) : row.original.defectFixed ? (
            <span className="text-pass">Yes</span>
          ) : (
            <span className="text-fail">No</span>
          ),
      },
      {
        id: "integrity",
        header: ({ column }) => <SortHeader label="Integrity" column={column} />,
        accessorFn: (row) => integrityTotal(row.integrity),
        cell: ({ row }) => <IntegrityChip integrity={row.original.integrity} />,
      },
      {
        id: "submitted",
        header: ({ column }) => <SortHeader label="Submitted" column={column} />,
        accessorFn: (row) => row.submittedAt ?? row.startedAt,
        cell: ({ row }) =>
          row.original.submittedAt ? (
            <span className="font-mono text-xs" title={formatUtc(row.original.submittedAt)}>
              <RelativeTime iso={row.original.submittedAt} />
            </span>
          ) : (
            <span className="text-muted-foreground">—</span>
          ),
        sortUndefined: "last",
      },
    ],
    [],
  );

  const table = useReactTable({
    data: rows,
    columns,
    state: { sorting, rowSelection: selection },
    getRowId: (row) => row.sessionId,
    onSortingChange: setSorting,
    onRowSelectionChange: setSelection,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: PAGE_SIZE } },
  });

  const selectedIds = Object.keys(selection).filter((id) => selection[id]);
  const filterQuery = filtersToSearchParams(filters).toString();
  const { pageIndex } = table.getState().pagination;
  const pageCount = table.getPageCount();
  const first = rows.length === 0 ? 0 : pageIndex * PAGE_SIZE + 1;
  const last = Math.min(rows.length, (pageIndex + 1) * PAGE_SIZE);

  return (
    <section aria-label="Sessions" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-medium">Sessions</h2>
        <span className="font-mono text-xs text-muted-foreground">
          {rows.length} {rows.length === 1 ? "session" : "sessions"}
          {selectedIds.length > 0 ? ` · ${selectedIds.length} selected` : ""}
        </span>
        <div className="ml-auto flex gap-2">
          {selectedIds.length >= 2 && selectedIds.length <= 3 ? (
            <Button asChild size="sm">
              <Link href={`/evaluator/compare?ids=${selectedIds.join(",")}`}>Compare selected ({selectedIds.length})</Link>
            </Button>
          ) : (
            <Button type="button" size="sm" disabled title="Tick 2 or 3 rows to compare">
              Compare selected{selectedIds.length > 0 ? ` (${selectedIds.length})` : ""}
            </Button>
          )}
          <ExportButton
            label={`Export selected${selectedIds.length > 0 ? ` (${selectedIds.length})` : ""}`}
            url={`/api/export/sessions.xlsx?ids=${selectedIds.join(",")}`}
            disabled={selectedIds.length === 0}
          />
          <ExportButton
            label={`Export filtered (${rows.length})`}
            url={`/api/export/sessions.xlsx${filterQuery ? `?${filterQuery}` : ""}`}
            disabled={rows.length === 0}
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border/80 bg-card/90 shadow-sm backdrop-blur-xs">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id}>
                {group.headers.map((header) => (
                  <TableHead
                    key={header.id}
                    className={cn("whitespace-nowrap", (header.column.columnDef.meta as { numeric?: boolean } | undefined)?.numeric && "text-right")}
                    aria-sort={
                      header.column.getIsSorted() === "asc" ? "ascending" : header.column.getIsSorted() === "desc" ? "descending" : "none"
                    }
                  >
                    {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={columns.length} className="h-24 text-center whitespace-normal text-muted-foreground">
                  {filterQuery === ""
                    ? "0 sessions yet. Sessions appear here as soon as a candidate starts a challenge."
                    : "0 sessions match these filters. Widen the date range or press Reset."}
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  data-state={row.getIsSelected() ? "selected" : undefined}
                  className="cursor-pointer"
                  tabIndex={0}
                  onClick={() => router.push(`/evaluator/sessions/${row.original.sessionId}`)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") router.push(`/evaluator/sessions/${row.original.sessionId}`);
                  }}
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell
                      key={cell.id}
                      className={cn(
                        "whitespace-nowrap",
                        (cell.column.columnDef.meta as { numeric?: boolean } | undefined)?.numeric && "text-right font-mono text-xs",
                      )}
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-xs text-muted-foreground">
          {first}–{last} of {rows.length}
        </span>
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs text-muted-foreground">
            Page {pageCount === 0 ? 0 : pageIndex + 1} of {pageCount}
          </span>
          <Button type="button" size="sm" variant="outline" disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}>
            Previous
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}>
            Next
          </Button>
        </div>
      </div>
    </section>
  );
}
