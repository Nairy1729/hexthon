import { LazyDashboardCharts } from "@/components/evaluator/LazyDashboardCharts";
import { FiltersBar } from "@/components/evaluator/FiltersBar";
import { SessionsTable } from "@/components/evaluator/SessionsTable";
import { StatTiles } from "@/components/evaluator/StatTiles";
import { PageHeader } from "@/components/shell/PageHeader";
import { parseFilters } from "@/lib/evaluator/filters";
import { getDashboardData } from "@/lib/evaluator/queries";
import { computeTiles } from "@/lib/evaluator/stats";

export const dynamic = "force-dynamic";

export default async function EvaluatorCandidatesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filters = parseFilters(await searchParams);
  const { rows, challenges } = await getDashboardData(filters);

  return (
    <main>
      <PageHeader
        title="Candidates"
        description="Compare sessions on correctness and token efficiency, open a scorecard, override a component, or export to Excel."
      />
      <div className="flex flex-col gap-4 px-4 py-4">
        <StatTiles tiles={computeTiles(rows)} />
        <FiltersBar filters={filters} challenges={challenges} />
        <LazyDashboardCharts rows={rows} />
        <SessionsTable key={JSON.stringify(filters)} rows={rows} filters={filters} />
      </div>
    </main>
  );
}
