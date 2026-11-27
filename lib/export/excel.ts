import ExcelJS from "exceljs";
import { INTEGRITY_TYPES, type ExportSession } from "./session";

export const SHEET_NAMES = ["Summary", "Criteria", "Prompts", "Runs", "Tokens", "Integrity"] as const;

const DATE_FORMAT = "yyyy-mm-dd hh:mm:ss";
const PERCENT_FORMAT = "0.0%";
const CURRENCY_FORMAT = "$#,##0.0000";
const INTEGER_FORMAT = "#,##0";

type Column = {
  header: string;
  width: number;
  format?: string;
  wrap?: boolean;
};

/** Writes a sheet: bold header, frozen first row, autofilter, widths, and per-column formats. */
function addSheet(
  workbook: ExcelJS.Workbook,
  name: (typeof SHEET_NAMES)[number],
  columns: Column[],
  rows: Array<Array<ExcelJS.CellValue>>,
): ExcelJS.Worksheet {
  const sheet = workbook.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = columns.map((column) => ({ header: column.header, width: column.width }));
  const header = sheet.getRow(1);
  header.font = { bold: true };
  header.alignment = { vertical: "middle" };
  header.height = 20;
  for (const row of rows) sheet.addRow(row);
  columns.forEach((column, index) => {
    const target = sheet.getColumn(index + 1);
    if (column.format) {
      target.eachCell({ includeEmpty: false }, (cell, rowNumber) => {
        if (rowNumber > 1) cell.numFmt = column.format as string;
      });
    }
    if (column.wrap) {
      target.eachCell({ includeEmpty: false }, (cell, rowNumber) => {
        if (rowNumber > 1) cell.alignment = { wrapText: true, vertical: "top" };
      });
    }
  });
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  return sheet;
}

const yesNo = (value: boolean | null): string => (value === null ? "" : value ? "Yes" : "No");
const orBlank = <T,>(value: T | null): T | "" => (value === null ? "" : value);

function summarySheet(workbook: ExcelJS.Workbook, sessions: ExportSession[]): void {
  const componentLabels = ["PQ", "PI", "TC", "DTC"];
  const columns: Column[] = [
    { header: "Candidate", width: 22 },
    { header: "Email", width: 30 },
    { header: "Challenge", width: 26 },
    { header: "Language", width: 11 },
    { header: "Phase", width: 14 },
    { header: "Started", width: 20, format: DATE_FORMAT },
    { header: "Submitted", width: 20, format: DATE_FORMAT },
    { header: "Time used (s)", width: 13, format: INTEGER_FORMAT },
    { header: "Total", width: 8 },
    { header: "Overridden total", width: 16 },
    ...componentLabels.flatMap((label) => [
      { header: `${label} raw`, width: 9 },
      { header: `${label} scaled`, width: 11 },
    ]),
    { header: "Grader mode", width: 18 },
    { header: "Tokens used", width: 12, format: INTEGER_FORMAT },
    { header: "Token budget", width: 13, format: INTEGER_FORMAT },
    { header: "Net saved tokens", width: 16, format: INTEGER_FORMAT },
    { header: "Savings", width: 10, format: PERCENT_FORMAT },
    { header: "Est. cost (USD)", width: 15, format: CURRENCY_FORMAT },
    { header: "Prompts", width: 9 },
    { header: "Runs", width: 7 },
    { header: "Best run", width: 16 },
    { header: "Defect fixed", width: 13 },
    ...INTEGRITY_TYPES.map((type) => ({ header: `Integrity: ${type}`, width: 16 })),
    { header: "Evaluator note", width: 40, wrap: true },
    { header: "Session ID", width: 38 },
  ];
  const rows = sessions.map((session) => [
    session.candidateName,
    session.candidateEmail,
    session.challenge,
    session.language,
    session.phase,
    orBlank(session.startedAt),
    orBlank(session.submittedAt),
    session.timeUsedSec,
    orBlank(session.total),
    orBlank(session.totalOverridden),
    ...componentLabels.flatMap((_, index) => {
      const component = session.components[index];
      return [component ? component.raw : "", component ? component.score : ""];
    }),
    orBlank(session.graderMode),
    session.tokensUsed,
    session.tokenBudget,
    orBlank(session.netSaved),
    session.savingsPct === null ? "" : session.savingsPct / 100,
    orBlank(session.costUsd),
    session.promptCount,
    session.runCount,
    session.bestRun,
    yesNo(session.defectFixed),
    ...INTEGRITY_TYPES.map((type) => session.integrityCounts[type] ?? 0),
    session.evaluatorNote,
    session.sessionId,
  ]);
  addSheet(workbook, "Summary", columns, rows);
}

/**
 * Builds the six-sheet workbook from sessions already mapped to the export
 * shape. Pure: no DB. Hidden test names appear in Runs-related evidence, so
 * the file is for evaluators only.
 */
export function buildWorkbookFromSessions(sessions: ExportSession[]): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Verdict";
  workbook.created = new Date();

  summarySheet(workbook, sessions);

  addSheet(
    workbook,
    "Criteria",
    [
      { header: "Session", width: 38 },
      { header: "Candidate", width: 22 },
      { header: "Component", width: 20 },
      { header: "Criterion", width: 34 },
      { header: "Points", width: 9 },
      { header: "Max", width: 7 },
      { header: "Evidence", width: 90, wrap: true },
    ],
    sessions.flatMap((session) =>
      session.criteria.map((criterion) => [
        session.sessionId,
        session.candidateName,
        criterion.component,
        criterion.criterion,
        criterion.points,
        criterion.max,
        criterion.evidence,
      ]),
    ),
  );

  addSheet(
    workbook,
    "Prompts",
    [
      { header: "Session", width: 38 },
      { header: "Candidate", width: 22 },
      { header: "Turn", width: 7 },
      { header: "Phase", width: 14 },
      { header: "Prompt", width: 80, wrap: true },
      { header: "Response length", width: 16, format: INTEGER_FORMAT },
      { header: "Tokens sent", width: 12, format: INTEGER_FORMAT },
      { header: "Raw tokens", width: 12, format: INTEGER_FORMAT },
      { header: "Cached tokens", width: 14, format: INTEGER_FORMAT },
      { header: "Saved tokens", width: 13, format: INTEGER_FORMAT },
      { header: "Techniques", width: 38 },
      { header: "Hints shown", width: 12 },
      { header: "Hints accepted", width: 14 },
    ],
    sessions.flatMap((session) =>
      session.prompts.map((prompt) => [
        session.sessionId,
        session.candidateName,
        prompt.turn,
        prompt.phase,
        prompt.prompt,
        prompt.responseLength,
        prompt.tokensSent,
        prompt.rawTokens,
        prompt.cachedTokens,
        prompt.savedTokens,
        prompt.techniques.join(", "),
        prompt.hintsShown,
        prompt.hintsAccepted,
      ]),
    ),
  );

  addSheet(
    workbook,
    "Runs",
    [
      { header: "Session", width: 38 },
      { header: "Candidate", width: 22 },
      { header: "Run", width: 6 },
      { header: "Phase", width: 14 },
      { header: "Passed", width: 8 },
      { header: "Total", width: 7 },
      { header: "Public passed", width: 14 },
      { header: "Public total", width: 13 },
      { header: "Hidden passed", width: 14 },
      { header: "Hidden total", width: 13 },
      { header: "Weighted score", width: 15, format: PERCENT_FORMAT },
      { header: "Duration (ms)", width: 14, format: INTEGER_FORMAT },
      { header: "Injection baseline", width: 18 },
    ],
    sessions.flatMap((session) =>
      session.runs.map((run) => [
        session.sessionId,
        session.candidateName,
        run.run,
        run.phase,
        run.passed,
        run.total,
        run.publicPassed,
        run.publicTotal,
        run.hiddenPassed,
        run.hiddenTotal,
        run.weightedScore,
        run.durationMs,
        run.baseline ? "Yes" : "No",
      ]),
    ),
  );

  addSheet(
    workbook,
    "Tokens",
    [
      { header: "Session", width: 38 },
      { header: "Candidate", width: 22 },
      { header: "Turn", width: 7 },
      { header: "Request type", width: 14 },
      { header: "Raw tokens", width: 12, format: INTEGER_FORMAT },
      { header: "Prompt tokens", width: 14, format: INTEGER_FORMAT },
      { header: "Completion tokens", width: 17, format: INTEGER_FORMAT },
      { header: "Actual tokens", width: 14, format: INTEGER_FORMAT },
      { header: "Cached tokens", width: 14, format: INTEGER_FORMAT },
      { header: "Saved tokens", width: 13, format: INTEGER_FORMAT },
      { header: "Techniques", width: 38 },
      { header: "Billable", width: 9 },
      { header: "Cost (USD)", width: 12, format: CURRENCY_FORMAT },
    ],
    sessions.flatMap((session) =>
      session.ledger.map((row) => [
        session.sessionId,
        session.candidateName,
        orBlank(row.turn),
        row.requestType,
        row.rawTokens,
        row.promptTokens,
        row.completionTokens,
        row.actualTokens,
        row.cachedTokens,
        row.savedTokens,
        row.techniques.join(", "),
        row.billable ? "Yes" : "No",
        row.costUsd,
      ]),
    ),
  );

  addSheet(
    workbook,
    "Integrity",
    [
      { header: "Session", width: 38 },
      { header: "Candidate", width: 22 },
      { header: "Type", width: 16 },
      { header: "Time", width: 20, format: DATE_FORMAT },
      { header: "Metadata", width: 60, wrap: true },
    ],
    sessions.flatMap((session) =>
      session.events.map((event) => [
        session.sessionId,
        session.candidateName,
        event.type,
        event.at,
        Object.keys(event.metadata).length === 0 ? "" : JSON.stringify(event.metadata),
      ]),
    ),
  );

  return workbook;
}

/** The six-sheet workbook for the given sessions. The loader is imported lazily so the builder above stays DB-free. */
export async function buildWorkbook(sessionIds: string[]): Promise<ExcelJS.Workbook> {
  const { loadExportSessions } = await import("./load");
  return buildWorkbookFromSessions(await loadExportSessions(sessionIds));
}

export function exportFilename(now: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  const date = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  return `verdict-export-${date}-${pad(now.getHours())}${pad(now.getMinutes())}.xlsx`;
}
