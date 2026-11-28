// @vitest-environment jsdom
import { act, createElement, type ComponentType } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminChallengeDetail } from "@/lib/admin/queries";
import { BugCatalogTab } from "./BugCatalogTab";
import { ReferenceTab } from "./ReferenceTab";
import { TestsTab } from "./TestsTab";
import type { TabProps } from "./editor-types";
import { panelIds, tabScope, triggerIds } from "./tab-ids";

vi.mock("@/app/actions/admin", () => ({
  saveTestsAction: vi.fn(),
  saveReferenceAction: vi.fn(),
  verifyReferenceAction: vi.fn(),
  saveBugTemplatesAction: vi.fn(),
  previewTemplateAction: vi.fn(),
}));

const CHALLENGE: AdminChallengeDetail = {
  id: "00000000-0000-4000-8000-000000000001",
  title: "LRU cache",
  slug: "lru-cache",
  difficulty: "medium",
  languages: ["python", "javascript"],
  timeLimitMin: 30,
  tokenBudget: 15000,
  statementMd: "# LRU cache",
  entry: { python: "run_lru", javascript: "runLru" },
  rubricWeights: { promptQuality: 40, promptImprovement: 10, testCases: 30, debugTestCases: 20 },
  isPublished: false,
  updatedAt: "2026-11-28T00:00:00.000Z",
  tests: [
    { id: "t1", name: "basic_put_get", visibility: "public", weight: 1, args: "[]", expected: "null" },
    { id: "t2", name: "eviction_order", visibility: "hidden", weight: 1, args: "[]", expected: "null" },
  ],
  references: [
    { language: "python", code: "def run_lru(capacity, ops):\n    return []\n", lastVerifiedAt: null, lastVerifiedPassed: null },
  ],
  templates: [
    {
      id: "b1",
      language: "python",
      key: "get_does_not_refresh",
      title: "Get does not refresh",
      description: "Get does not refresh recency",
      transform: { type: "line_delete", pattern: "move_to_end", occurrence: 1 },
      targetTestNames: [],
      localizationKeywords: ["get"],
      lastPreviewFailed: null,
    },
  ],
  sessionCount: 0,
  checklist: { items: [], passed: false, failing: [] },
};

const PROPS: TabProps = {
  challengeId: CHALLENGE.id,
  challenge: CHALLENGE,
  onSaved: () => undefined,
  onRefresh: () => undefined,
  onDirtyChange: () => undefined,
  registerSave: () => undefined,
  shared: {
    verifyResults: {},
    setVerifyResult: () => undefined,
    previews: {},
    setPreview: () => undefined,
    busy: null,
    setBusy: () => undefined,
  },
};

const TABS: Array<[string, ComponentType<TabProps>]> = [
  ["Tests", TestsTab],
  ["Reference solutions", ReferenceTab],
  ["Bug catalog", BugCatalogTab],
];

describe("editor tab hydration", () => {
  let errors: string[];

  beforeEach(() => {
    errors = [];
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      errors.push(args.map(String).join(" "));
    });
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it.each(TABS)("hydrates the %s tab without console errors", async (_label, Tab) => {
    const html = renderToString(createElement(Tab, PROPS));
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.appendChild(container);

    const recoverable: unknown[] = [];
    await act(async () => {
      hydrateRoot(container, createElement(Tab, PROPS), { onRecoverableError: (error) => recoverable.push(error) });
    });

    expect(recoverable).toEqual([]);
    expect(errors).toEqual([]);
  });

  it("renders the same markup twice, so ids do not depend on render order", () => {
    renderToString(createElement(TestsTab, { ...PROPS, challengeId: null, challenge: null }));
    const first = renderToString(createElement(ReferenceTab, PROPS));
    const second = renderToString(createElement(ReferenceTab, PROPS));
    expect(second).toBe(first);
  });

  it("builds tab and panel ids from the slug and language, with no random part", () => {
    const scope = tabScope("reference", CHALLENGE.slug);
    expect(triggerIds(scope, "python")).toEqual({
      id: "reference-lru-cache-python-trigger",
      "aria-controls": "reference-lru-cache-python-panel",
    });
    expect(panelIds(scope, "python")).toEqual({
      id: "reference-lru-cache-python-panel",
      "aria-labelledby": "reference-lru-cache-python-trigger",
    });
    expect(tabScope("editor", null)).toBe("editor-new");
  });
});
