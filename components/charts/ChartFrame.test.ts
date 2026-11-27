import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChartFrame, type ChartFrameProps } from "./ChartFrame";
import { placeTooltip } from "./ChartTooltip";
import { chartSummary, type ChartColumn } from "./summary";

type Row = { turn: string; raw: number; sent: number };

const DATA: Row[] = [
  { turn: "T1", raw: 1200, sent: 900 },
  { turn: "T2", raw: 3400, sent: 1500 },
];
const COLUMNS: ChartColumn<Row>[] = [
  { key: "turn", header: "Turn" },
  { key: "raw", header: "Raw" },
  { key: "sent", header: "Sent" },
];

function render(props: Partial<ChartFrameProps<Row>>): string {
  const full: ChartFrameProps<Row> = {
    title: "Prompt tokens per turn",
    data: DATA,
    columns: COLUMNS,
    emptyMessage: "No prompts were sent, so there is nothing to chart.",
    children: () => createElement("svg", { "data-testid": "chart" }),
    ...props,
  };
  return renderToStaticMarkup(createElement(ChartFrame<Row>, full));
}

describe("ChartFrame", () => {
  it("shows the empty message with one action and no summary", () => {
    const html = render({ data: [], emptyAction: createElement("a", { href: "/evaluator" }, "Clear filters") });
    expect(html).toContain("No prompts were sent, so there is nothing to chart.");
    expect(html.match(/<a /g)?.length).toBe(1);
    expect(html).not.toContain("figcaption");
    expect(html).toMatch(/<button[^>]*disabled/);
  });

  it("renders a busy skeleton while loading", () => {
    const html = render({ loading: true });
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("Loading Prompt tokens per turn");
    expect(html).toContain('data-slot="skeleton"');
    expect(html).not.toContain('data-testid="chart"');
  });

  it("renders the same data as an accessible table in table view", () => {
    const html = render({ defaultView: "table" });
    expect(html).toContain("<table");
    expect(html).toContain('scope="col"');
    expect(html).toContain(">Raw</th>");
    expect(html).toContain(">3,400</td>");
    expect(html).toContain(">T1</td>");
    expect(html).toContain('aria-pressed="true"');
  });

  it("wraps the chart in a labelled figure with a hidden summary sentence", () => {
    const html = render({});
    expect(html).toContain('<figure aria-label="Prompt tokens per turn"');
    expect(html).toContain(
      '<figcaption class="sr-only">Prompt tokens per turn: 2 rows. Raw ranges from 1,200 to 3,400. Sent ranges from 900 to 1,500.</figcaption>',
    );
    expect(render({ summary: "Custom sentence." })).toContain('<figcaption class="sr-only">Custom sentence.</figcaption>');
  });

  it("reserves the body height before the chart is measured", () => {
    const html = render({ height: "hero" });
    expect(html).toContain("--chart-h:320px");
    expect(html).toContain("min-h-[200px]");
    expect(html).not.toContain('data-testid="chart"');
  });
});

describe("chartSummary", () => {
  it("describes empty data", () => {
    expect(chartSummary("Scores", [], COLUMNS)).toBe("Scores: no data.");
  });
});

describe("placeTooltip", () => {
  const box = { width: 400, height: 200 };
  const tip = { width: 160, height: 80 };
  it("flips left near the right edge and below near the top", () => {
    expect(placeTooltip({ x: 380, y: 20 }, tip, box)).toEqual({ left: 208, top: 32 });
  });
  it("stays inside the box", () => {
    const { left, top } = placeTooltip({ x: 10, y: 190 }, { width: 500, height: 300 }, box);
    expect(left).toBe(4);
    expect(top).toBe(4);
  });
});
