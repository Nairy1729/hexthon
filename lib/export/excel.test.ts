import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { computeScorecard } from "@/lib/scoring";
import { heuristicGrader } from "@/lib/scoring/grader";
import {
  copyPaster,
  manualCoder,
  neverDebugged,
  oneShotExpert,
  steadyImprover,
  unresolvedDebugger,
} from "@/lib/scoring/__fixtures__";
import { buildWorkbookFromSessions, exportFilename, SHEET_NAMES } from "./excel";
import { toExportSession, type ExportSession } from "./session";

const fixtures = [
  ["oneShotExpert", oneShotExpert],
  ["steadyImprover", steadyImprover],
  ["neverDebugged", neverDebugged],
  ["copyPaster", copyPaster],
  ["unresolvedDebugger", unresolvedDebugger],
  ["manualCoder", manualCoder],
] as const;

function exportShape(): Array<{ name: string; session: ExportSession }> {
  return fixtures.map(([name, input]) => {
    const breakdown = computeScorecard(input, heuristicGrader(input));
    return {
      name,
      session: toExportSession(input, breakdown, {
        candidateEmail: `${name}@example.test`,
        evaluatorNote: name === "steadyImprover" ? "Strong second prompt." : null,
        overrides: [],
        totalOverridden: name === "neverDebugged" ? 85 : null,
      }),
    };
  });
}

async function roundTrip(sessions: ExportSession[]): Promise<ExcelJS.Workbook> {
  const buffer = await buildWorkbookFromSessions(sessions).xlsx.writeBuffer();
  const parsed = new ExcelJS.Workbook();
  await parsed.xlsx.load(buffer as ArrayBuffer);
  return parsed;
}

describe("buildWorkbookFromSessions", () => {
  const shaped = exportShape();
  const sessions = shaped.map((entry) => entry.session);

  it("writes the six sheets in order", async () => {
    const workbook = await roundTrip(sessions);
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([...SHEET_NAMES]);
  });

  it("writes a bold, frozen, filtered header row on every sheet", async () => {
    const workbook = await roundTrip(sessions);
    for (const sheet of workbook.worksheets) {
      expect(sheet.getRow(1).font?.bold, sheet.name).toBe(true);
      expect(sheet.views[0]?.state, sheet.name).toBe("frozen");
      expect(sheet.views[0]).toMatchObject({ ySplit: 1 });
      expect(sheet.autoFilter, sheet.name).toBeTruthy();
    }
  });

  it("names the expected header cells", async () => {
    const workbook = await roundTrip(sessions);
    const header = (sheet: string) =>
      (workbook.getWorksheet(sheet)?.getRow(1).values as Array<string | undefined>).slice(1);
    expect(header("Summary").slice(0, 10)).toEqual([
      "Candidate", "Email", "Challenge", "Language", "Phase", "Started", "Submitted", "Time used (s)", "Total", "Overridden total",
    ]);
    expect(header("Summary")).toEqual(expect.arrayContaining(["PQ raw", "DTC scaled", "Grader mode", "Savings", "Est. cost (USD)", "Defect fixed", "Integrity: tab_blur", "Evaluator note"]));
    expect(header("Criteria")).toEqual(["Session", "Candidate", "Component", "Criterion", "Points", "Max", "Evidence"]);
    expect(header("Prompts")).toEqual(expect.arrayContaining(["Turn", "Prompt", "Response length", "Tokens sent", "Raw tokens", "Cached tokens", "Saved tokens", "Techniques", "Hints shown", "Hints accepted"]));
    expect(header("Runs")).toEqual(expect.arrayContaining(["Run", "Passed", "Weighted score", "Duration (ms)", "Injection baseline"]));
    expect(header("Tokens")).toEqual(expect.arrayContaining(["Request type", "Billable", "Cost (USD)"]));
    expect(header("Integrity")).toEqual(["Session", "Candidate", "Type", "Time", "Metadata"]);
  });

  it("writes one Summary row per session, in order, with the fixture total", async () => {
    const workbook = await roundTrip(sessions);
    const summary = workbook.getWorksheet("Summary");
    expect(summary?.rowCount).toBe(1 + sessions.length);
    const totalColumn = 9;
    sessions.forEach((session, index) => {
      const row = summary?.getRow(index + 2);
      expect(row?.getCell(1).value).toBe(session.candidateName);
      expect(row?.getCell(2).value).toBe(`${shaped[index]?.name}@example.test`);
      expect(row?.getCell(totalColumn).value).toBe(session.total);
    });
    // The Summary total equals what scoring computed for the fixture.
    const expected = computeScorecard(steadyImprover, heuristicGrader(steadyImprover)).total;
    expect(summary?.getRow(3).getCell(totalColumn).value).toBe(expected);
    expect(summary?.getRow(2 + 2).getCell(10).value).toBe(85);
  });

  it("writes one detail row per criterion, prompt, run, ledger row, and event", async () => {
    const workbook = await roundTrip(sessions);
    const count = (pick: (session: ExportSession) => number) => sessions.reduce((sum, session) => sum + pick(session), 0);
    expect(workbook.getWorksheet("Criteria")?.rowCount).toBe(1 + count((s) => s.criteria.length));
    expect(workbook.getWorksheet("Prompts")?.rowCount).toBe(1 + count((s) => s.prompts.length));
    expect(workbook.getWorksheet("Runs")?.rowCount).toBe(1 + count((s) => s.runs.length));
    expect(workbook.getWorksheet("Tokens")?.rowCount).toBe(1 + count((s) => s.ledger.length));
    expect(workbook.getWorksheet("Integrity")?.rowCount).toBe(1 + count((s) => s.events.length));
    expect(count((s) => s.criteria.length)).toBeGreaterThan(0);
    expect(count((s) => s.runs.length)).toBeGreaterThan(0);
  });

  it("applies number formats to percent, currency, and date columns", async () => {
    const workbook = await roundTrip(sessions);
    const summary = workbook.getWorksheet("Summary");
    const headers = (summary?.getRow(1).values as Array<string | undefined>) ?? [];
    const column = (name: string) => headers.indexOf(name);
    expect(summary?.getRow(2).getCell(column("Savings")).numFmt).toBe("0.0%");
    expect(summary?.getRow(2).getCell(column("Est. cost (USD)")).numFmt).toBe("$#,##0.0000");
    expect(summary?.getRow(2).getCell(column("Started")).numFmt).toBe("yyyy-mm-dd hh:mm:ss");
  });

  it("keeps hidden test names in evidence, since the file is for evaluators", async () => {
    const workbook = await roundTrip(sessions);
    const evidence: string[] = [];
    workbook.getWorksheet("Criteria")?.eachRow((row, number) => {
      if (number > 1) evidence.push(String(row.getCell(7).value ?? ""));
    });
    expect(evidence.every((text) => text.length > 0)).toBe(true);
  });

  it("builds a workbook with headers only for an empty selection", async () => {
    const workbook = await roundTrip([]);
    expect(workbook.worksheets).toHaveLength(6);
    expect(workbook.getWorksheet("Summary")?.rowCount).toBe(1);
  });
});

describe("exportFilename", () => {
  it("formats the local timestamp as YYYYMMDD-HHmm", () => {
    expect(exportFilename(new Date(2026, 10, 27, 9, 5))).toBe("verdict-export-20261127-0905.xlsx");
  });
});
