"use client";

import { useId, useState, type CSSProperties, type ReactNode } from "react";
import { Table2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { ChartSkeleton, type SkeletonShape } from "./ChartSkeleton";
import { useElementSize } from "./hooks";
import { chartSummary, formatCell, isNumericColumn, type ChartColumn } from "./summary";
import { CHART_HEIGHTS, DEFAULT_ASPECT, chartHeightPx, type ChartHeight } from "./theme";

export type ChartSize = { width: number; height: number };

export type ChartFrameProps<Row> = {
  title: string;
  description?: string;
  /** Fixed body height above a 1100px container: dense 160, default 240, hero 320, or pixels. */
  height?: ChartHeight;
  /** Body aspect ratio below a 1100px container. Defaults to 16/9. */
  aspect?: number;
  data: readonly Row[];
  columns: readonly ChartColumn<Row>[];
  emptyMessage: string;
  /** The single action offered by the empty state. */
  emptyAction?: ReactNode;
  loading?: boolean;
  skeleton?: SkeletonShape;
  /** The hidden summary sentence; built from `data` and `columns` when omitted. */
  summary?: string;
  /** Rendered under the body, inside the frame (captions, fallbacks). */
  footer?: ReactNode;
  defaultView?: "chart" | "table";
  headingLevel?: 2 | 3;
  className?: string;
  /** The chart, rendered only once the body width is known. */
  children: ReactNode | ((size: ChartSize) => ReactNode);
};

function DataTable<Row>({ title, data, columns }: { title: string; data: readonly Row[]; columns: readonly ChartColumn<Row>[] }) {
  const numeric = columns.map((column) => column.align === "right" || (column.align !== "left" && isNumericColumn(column, data)));
  return (
    <Table className="font-mono text-[13px]">
      <TableCaption className="sr-only">{title}</TableCaption>
      <TableHeader>
        <TableRow>
          {columns.map((column, index) => (
            <TableHead key={column.key} scope="col" className={cn("h-8 font-sans text-xs text-muted-foreground", numeric[index] && "text-right")}>
              {column.header}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {data.map((row, rowIndex) => (
          <TableRow key={rowIndex}>
            {columns.map((column, index) => (
              <TableCell key={column.key} className={cn("py-1", numeric[index] && "text-right tabular-nums")}>
                {formatCell(column, row)}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/**
 * The shell every chart renders in: a header with a Table toggle, a body that reserves its height
 * before the chart is measured, a skeleton, an empty state, an accessible table view and a hidden
 * one-sentence summary. Above a 1100px container the body has a fixed height; below it follows
 * the aspect ratio, never shorter than 200px nor taller than the hero height.
 */
export function ChartFrame<Row>({
  title,
  description,
  height = "default",
  aspect,
  data,
  columns,
  emptyMessage,
  emptyAction,
  loading = false,
  skeleton = "bars",
  summary,
  footer,
  defaultView = "chart",
  headingLevel = 3,
  className,
  children,
}: ChartFrameProps<Row>) {
  const [view, setView] = useState<"chart" | "table">(defaultView);
  const { ref, size } = useElementSize<HTMLElement>();
  const headingId = useId();
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const empty = !loading && data.length === 0;
  const showTable = view === "table" && !loading && !empty;
  const px = chartHeightPx(height);
  const bodyStyle = {
    "--chart-h": `${px}px`,
    "--chart-max": `${Math.max(px, CHART_HEIGHTS.hero)}px`,
    "--chart-aspect": String(aspect ?? DEFAULT_ASPECT),
  } as CSSProperties;

  let body: ReactNode;
  if (loading) {
    body = (
      <>
        <span className="sr-only">Loading {title}</span>
        <ChartSkeleton shape={skeleton} />
      </>
    );
  } else if (empty) {
    body = (
      <div className="flex size-full flex-col items-center justify-center gap-2 border border-dashed border-border px-4 text-center">
        <p className="text-sm text-muted-foreground">{emptyMessage}</p>
        {emptyAction ?? null}
      </div>
    );
  } else if (showTable) {
    body = (
      <div className="absolute inset-0 overflow-auto">
        <DataTable title={title} data={data} columns={columns} />
      </div>
    );
  } else if (!size) {
    body = <ChartSkeleton shape={skeleton} />;
  } else {
    body = typeof children === "function" ? children(size) : children;
  }

  return (
    <section aria-labelledby={headingId} className={cn("@container flex min-w-0 flex-col rounded-card border border-border bg-card", className)}>
      <header className="flex min-w-0 items-start justify-between gap-2 px-3 pt-3 pb-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <Heading id={headingId} className="truncate text-sm font-medium">
            {title}
          </Heading>
          {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
        </div>
        <Button
          type="button"
          variant={view === "table" ? "secondary" : "ghost"}
          size="xs"
          aria-pressed={view === "table"}
          disabled={loading || empty}
          onClick={() => setView((current) => (current === "table" ? "chart" : "table"))}
          className="shrink-0 print:hidden"
        >
          <Table2 aria-hidden />
          Table
        </Button>
      </header>
      <div className="flex min-w-0 flex-col gap-2 px-3 pb-3">
        <figure
          ref={ref}
          aria-label={title}
          aria-busy={loading || undefined}
          style={bodyStyle}
          className={cn(
            "relative m-0 aspect-(--chart-aspect) max-h-(--chart-max) min-h-[200px] w-full min-w-0 overflow-hidden",
            "@min-[1100px]:aspect-auto @min-[1100px]:h-(--chart-h) @min-[1100px]:max-h-none @min-[1100px]:min-h-0",
            !empty && !loading && view === "chart" && "print:hidden",
          )}
        >
          {body}
          {!loading && !empty ? <figcaption className="sr-only">{summary ?? chartSummary(title, data, columns)}</figcaption> : null}
        </figure>
        {!loading && !empty && view === "chart" ? (
          <div className="hidden print:block">
            <DataTable title={title} data={data} columns={columns} />
          </div>
        ) : null}
        {footer}
      </div>
    </section>
  );
}
