import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

const persona = vi.hoisted(() => ({ current: "candidate" as "candidate" | "evaluator" | "admin" }));
const exporter = vi.hoisted(() => ({
  buildWorkbook: vi.fn(async () => {
    const { default: ExcelJS } = await import("exceljs");
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet("Summary").addRow(["ok"]);
    return workbook;
  }),
  listSessionIds: vi.fn(async () => ["7d4d4e7e-0f43-4a1d-9a63-5c1f3d1d9e11"]),
}));

vi.mock("@/lib/persona", () => ({ getPersona: async () => persona.current }));
vi.mock("@/lib/export/excel", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/export/excel")>()),
  buildWorkbook: exporter.buildWorkbook,
}));
vi.mock("@/lib/evaluator/queries", () => ({ listSessionIds: exporter.listSessionIds }));

const ID = "7d4d4e7e-0f43-4a1d-9a63-5c1f3d1d9e11";
const request = (query: string) => new NextRequest(`http://localhost/api/export/sessions.xlsx${query}`);

// The first import pulls in the route and its workbook builder, slow on a busy machine.
vi.setConfig({ testTimeout: 30_000 });

describe("GET /api/export/sessions.xlsx", () => {
  it("answers 403 to a candidate without building a workbook", async () => {
    persona.current = "candidate";
    const { GET } = await import("./route");
    const response = await GET(request(`?ids=${ID}`));
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "forbidden" });
    expect(exporter.buildWorkbook).not.toHaveBeenCalled();
  });

  it("returns an xlsx attachment for an evaluator", async () => {
    persona.current = "evaluator";
    const { GET } = await import("./route");
    const response = await GET(request(`?ids=${ID}`));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(response.headers.get("content-disposition")).toMatch(/^attachment; filename="verdict-export-\d{8}-\d{4}\.xlsx"$/);
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(String.fromCharCode(bytes[0] ?? 0, bytes[1] ?? 0)).toBe("PK");
  });

  it("uses the dashboard filters when no ids are given", async () => {
    persona.current = "admin";
    const { GET } = await import("./route");
    const response = await GET(request("?language=python&phase=submitted"));
    expect(response.status).toBe(200);
    expect(exporter.listSessionIds).toHaveBeenCalledWith({ language: "python", phase: "submitted" });
  });

  it("rejects malformed ids with 400", async () => {
    persona.current = "evaluator";
    const { GET } = await import("./route");
    expect((await GET(request("?ids=not-an-id"))).status).toBe(400);
  });
});
