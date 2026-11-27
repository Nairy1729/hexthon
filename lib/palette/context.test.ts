import { describe, expect, it } from "vitest";
import { contextFor, NAVIGATE } from "./context";

const id = "123e4567-e89b-42d3-a456-426614174000";

describe("contextFor", () => {
  it("recognizes the workspace and the two scorecard pages", () => {
    expect(contextFor(`/candidate/session/${id}`)).toEqual({ kind: "workspace", sessionId: id });
    expect(contextFor(`/candidate/session/${id}/scorecard`)).toEqual({ kind: "scorecard", sessionId: id });
    expect(contextFor(`/evaluator/sessions/${id}`)).toEqual({ kind: "scorecard", sessionId: id });
  });

  it("treats everything else as no context", () => {
    expect(contextFor("/evaluator")).toEqual({ kind: "other", sessionId: null });
    expect(contextFor(`/evaluator/sessions/${id}/replay`)).toEqual({ kind: "other", sessionId: null });
    expect(contextFor("/candidate/session/not-an-id")).toEqual({ kind: "other", sessionId: null });
  });
});

describe("NAVIGATE", () => {
  it("offers every persona the landing page and hides admin pages from candidates", () => {
    expect(NAVIGATE.find((item) => item.href === "/")?.personas).toContain("candidate");
    expect(NAVIGATE.filter((item) => item.href.startsWith("/admin")).every((item) => !item.personas.includes("candidate"))).toBe(true);
  });
});
