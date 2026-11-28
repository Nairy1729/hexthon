import { describe, expect, it } from "vitest";
import { checkDesign, scanSource } from "./check-design";

describe("recharts imports", () => {
  const rule = "recharts outside components/charts";
  const rules = (file: string, source: string) => scanSource(file, source).map((v) => v.rule);

  it("flags recharts imports under app/ and components/ outside components/charts/", () => {
    expect(rules("components/evaluator/DashboardCharts.tsx", 'import { Bar } from "recharts";')).toEqual([rule]);
    expect(rules("app/evaluator/page.tsx", "import type { TooltipProps } from 'recharts';")).toEqual([rule]);
    expect(rules("components\\scorecard\\TokenChart.tsx", 'const m = import("recharts");')).toEqual([rule]);
    expect(rules("components/workspace/X.tsx", '} from "recharts/types/component/Tooltip";')).toEqual([rule]);
  });

  it("allows them in components/charts/ and outside the UI roots", () => {
    expect(rules("components/charts/Bars.tsx", 'import { Bar } from "recharts";')).toEqual([]);
    expect(rules("components\\charts\\SparkBars.tsx", 'import { Bar } from "recharts";')).toEqual([]);
    expect(rules("lib/report.ts", 'import { Bar } from "recharts";')).toEqual([]);
    expect(rules("components/evaluator/Notes.tsx", 'const label = "recharts-free";')).toEqual([]);
  });
});

describe("the repository", () => {
  it("has no design violations in app/ and components/", () => {
    expect(checkDesign()).toEqual([]);
  });
});
