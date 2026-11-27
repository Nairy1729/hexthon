import { describe, expect, it } from "vitest";
import { checkDesign, scanSource } from "./check-design";

describe("scanSource", () => {
  const rules = (source: string) => scanSource("f.tsx", source).map((v) => v.rule);

  it("flags hex colors, large radii, heavy shadows, gradients and blur", () => {
    expect(rules('const c = "#1f4e79";')).toEqual(["hex color"]);
    expect(rules('<div className="rounded-xl" />')).toEqual(["rounded-xl/2xl/3xl"]);
    expect(rules('<div className="shadow-lg" />')).toEqual(["shadow-md/lg/xl"]);
    expect(rules('<div className="bg-gradient-to-r" />')).toEqual(["gradient"]);
    expect(rules('<div className="backdrop-blur-sm" />')).toEqual(["backdrop blur"]);
    expect(rules('<div className="text-red-600" />')).toEqual(["Tailwind palette color"]);
  });

  it("flags emoji but not plain punctuation or anchors", () => {
    expect(rules("Done \u{1F389}")).toEqual(["emoji"]);
    expect(rules('<a href="#section">Jump</a>')).toEqual([]);
    expect(rules('<div className="rounded-lg shadow-none border" />')).toEqual([]);
  });
});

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

describe("radial-gradient allowance", () => {
  it("allows a radial-gradient only in components/landing/Ambient.tsx", () => {
    const source = 'const a = "radial-gradient(circle, red, blue)";';
    expect(scanSource("components/landing/Ambient.tsx", source)).toEqual([]);
    expect(scanSource("components/landing/Other.tsx", source).map((v) => v.rule)).toContain("gradient");
    expect(scanSource("components/landing/Ambient.tsx", 'x = "linear-gradient(red, blue)"').length).toBeGreaterThan(0);
  });
});
