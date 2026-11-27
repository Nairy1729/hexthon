import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getPersona: vi.fn(),
  getScorecardDto: vi.fn(),
  scoreInBackground: vi.fn(),
  getSessionState: vi.fn(),
}));

vi.mock("@/lib/persona", () => ({ getPersona: mocks.getPersona }));
vi.mock("@/lib/scoring/service", () => ({
  getScorecardDto: mocks.getScorecardDto,
  scoreInBackground: mocks.scoreInBackground,
}));
vi.mock("@/lib/session/queries", () => ({ getSessionState: mocks.getSessionState }));

import { GET } from "./route";

const SESSION_ID = "6f0c1c36-60b9-4f6b-9a8e-0e4d2b3e1a11";
const completed = { status: "completed", error: null, total: 80 };

function call(query = "") {
  return GET(
    new NextRequest(`http://localhost/api/sessions/${SESSION_ID}/scorecard${query}`),
    { params: Promise.resolve({ sessionId: SESSION_ID }) },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSessionState.mockResolvedValue({ id: SESSION_ID, phase: "submitted" });
  mocks.getScorecardDto.mockResolvedValue(completed);
});

describe("GET /api/sessions/[sessionId]/scorecard audience", () => {
  it.each(["admin", "evaluator", "candidate"])(
    "redacts for audience=candidate when the persona is %s",
    async (persona) => {
      mocks.getPersona.mockResolvedValue(persona);
      await call("?audience=candidate");
      expect(mocks.getScorecardDto).toHaveBeenCalledWith(SESSION_ID, "candidate");
    },
  );

  it("redacts for the candidate persona even without a query", async () => {
    mocks.getPersona.mockResolvedValue("candidate");
    await call();
    expect(mocks.getScorecardDto).toHaveBeenCalledWith(SESSION_ID, "candidate");
  });

  it.each(["evaluator", "admin"])("returns evaluator detail to the %s persona", async (persona) => {
    mocks.getPersona.mockResolvedValue(persona);
    await call();
    expect(mocks.getScorecardDto).toHaveBeenCalledWith(SESSION_ID, "evaluator");
  });

  it("does not let a candidate persona request evaluator detail", async () => {
    mocks.getPersona.mockResolvedValue("candidate");
    await call("?audience=evaluator");
    expect(mocks.getScorecardDto).toHaveBeenCalledWith(SESSION_ID, "candidate");
  });

  it("answers 409 for a session that is still open", async () => {
    mocks.getPersona.mockResolvedValue("admin");
    mocks.getSessionState.mockResolvedValue({ id: SESSION_ID, phase: "debugging" });
    const response = await call();
    expect(response.status).toBe(409);
    expect(mocks.getScorecardDto).not.toHaveBeenCalled();
  });
});
