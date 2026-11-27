import { formatInt, formatNumber } from "@/lib/format/number";

export type ChartColumn<Row> = {
  key: keyof Row & string;
  header: string;
  format?: (value: Row[keyof Row & string], row: Row) => string;
  align?: "left" | "right";
};

/** The display string of one table cell: the column's formatter, or a plain en-US rendering. */
export function formatCell<Row>(column: ChartColumn<Row>, row: Row): string {
  const value = row[column.key];
  if (column.format) return column.format(value, row);
  if (value === null || value === undefined) return "—";
  if (typeof value === "number") return Number.isInteger(value) ? formatInt(value) : formatNumber(value);
  return String(value);
}

export function isNumericColumn<Row>(column: ChartColumn<Row>, data: readonly Row[]): boolean {
  return data.length > 0 && data.every((row) => typeof row[column.key] === "number" && Number.isFinite(row[column.key]));
}

/**
 * One sentence for screen readers, built from the data: the row count and the range of the first
 * two numeric columns, e.g. "Prompt tokens per turn: 4 rows. Raw ranges from 1,200 to 3,400."
 */
export function chartSummary<Row>(title: string, data: readonly Row[], columns: readonly ChartColumn<Row>[]): string {
  if (data.length === 0) return `${title}: no data.`;
  const parts = [`${title}: ${formatInt(data.length)} ${data.length === 1 ? "row" : "rows"}.`];
  for (const column of columns.filter((item) => isNumericColumn(item, data)).slice(0, 2)) {
    let minRow = data[0] as Row;
    let maxRow = data[0] as Row;
    for (const row of data) {
      if ((row[column.key] as number) < (minRow[column.key] as number)) minRow = row;
      if ((row[column.key] as number) > (maxRow[column.key] as number)) maxRow = row;
    }
    parts.push(`${column.header} ranges from ${formatCell(column, minRow)} to ${formatCell(column, maxRow)}.`);
  }
  return parts.join(" ");
}
