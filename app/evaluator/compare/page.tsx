import Link from "next/link";
import { redirect } from "next/navigation";
import { CompareView } from "@/components/compare/CompareView";
import { EmptyState } from "@/components/shell/EmptyState";
import { PageHeader } from "@/components/shell/PageHeader";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { parseCompareIds } from "@/lib/compare/build";
import { loadCompare } from "@/lib/compare/load";
import { getPersona } from "@/lib/persona";

export const dynamic = "force-dynamic";

const back = (
  <Button asChild variant="outline" size="sm">
    <Link href="/evaluator">Back to candidates</Link>
  </Button>
);

/** Compare 2 or 3 scored sessions side by side. `/evaluator/compare?ids=a,b`. Evaluator and admin only. */
export default async function ComparePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if ((await getPersona()) === "candidate") redirect("/candidate");
  const raw = (await searchParams).ids;
  const parsed = parseCompareIds(Array.isArray(raw) ? raw.join(",") : raw);

  if (!parsed.ok) {
    return (
      <main>
        <PageHeader title="Compare candidates" description="Two or three scorecards side by side." actions={back} />
        <div className="px-4 py-4">
          <EmptyState title="Choose 2 or 3 sessions" description={`${parsed.message} Tick the rows on the candidates table, then choose Compare selected.`} />
        </div>
      </main>
    );
  }

  const { columns, unscored, missing } = await loadCompare(parsed.ids);
  return (
    <main>
      <PageHeader
        title="Compare candidates"
        description={columns.length > 0 ? columns.map((column) => column.candidateName).join(" vs ") : "No scored sessions to compare."}
        actions={back}
      />
      {unscored.length + missing.length > 0 ? (
        <div className="flex flex-col gap-2 px-4 pt-4">
          {unscored.map((item) => (
            <Alert key={item.sessionId}>
              <AlertTitle>Not scored yet</AlertTitle>
              <AlertDescription>{item.reason}</AlertDescription>
            </Alert>
          ))}
          {missing.map((id) => (
            <Alert key={id} variant="destructive">
              <AlertTitle>Session not found</AlertTitle>
              <AlertDescription className="font-mono">{id}</AlertDescription>
            </Alert>
          ))}
        </div>
      ) : null}
      {columns.length < 2 ? (
        <div className="px-4 py-4">
          <EmptyState title={`${columns.length} scored ${columns.length === 1 ? "session" : "sessions"}`} description="A comparison needs at least 2 scored sessions. Pick others from the candidates table." />
        </div>
      ) : (
        <CompareView columns={columns} />
      )}
    </main>
  );
}
