import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ScoreRing } from "./ScoreRing";
import type { Trace } from "@/lib/landing/traceSchema";

type Rows = Trace["daniel"]["rows"];

function Side({ name, total, prompt, rows }: { name: string; total: number; prompt: string; rows: Rows }) {
  return (
    <article className="flex min-w-0 flex-col gap-4 rounded-xl border border-border/80 bg-card/80 p-6 shadow-sm backdrop-blur-sm transition-all duration-300 hover:border-primary/40 hover:shadow-md">
      <div className="flex items-center gap-3">
        <ScoreRing value={total} shown={total} toneTotal={total} />
        <div className="flex min-w-0 flex-col">
          <span className="text-sm font-semibold">{name}</span>
          <span className="font-mono text-xs text-muted-foreground">first prompt</span>
        </div>
      </div>
      <p className="line-clamp-4 font-mono text-xs leading-4 break-words text-muted-foreground">{prompt}</p>
      <ul className="divide-y divide-border border-t border-border">
        {rows.map((row) => (
          <li key={row.label} className="flex flex-col gap-0.5 py-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm">{row.label}</span>
              <span className="font-mono text-xs">
                {row.points}
                <span className="text-muted-foreground"> / {row.max}</span>
              </span>
            </div>
            <p className="line-clamp-2 text-xs text-muted-foreground">{row.evidence}</p>
          </li>
        ))}
      </ul>
    </article>
  );
}

/** Two sessions on the same challenge, scored from the same tests: the prompts are the difference. */
export function CompareSection({ trace, ids }: { trace: Trace; ids: { priya: string; daniel: string } | null }) {
  const href = ids ? `/evaluator/compare?ids=${ids.priya},${ids.daniel}` : "/evaluator";
  return (
    <section aria-labelledby="same-challenge" className="flex flex-col gap-6 border-t border-border py-16">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="same-challenge" className="text-lg font-semibold tracking-tight">
            Same challenge, different prompts
          </h2>
          <p className="text-sm text-muted-foreground">
            Both sat {trace.challenge.title} with {trace.priya.tests.length} tests. The scorecards read the prompts, not just the results.
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href={href}>{ids ? "Compare them side by side" : "Open the evaluator"}</Link>
        </Button>
      </div>
      <div className="grid gap-4 min-[1100px]:grid-cols-2">
        <Side name={trace.priya.name} total={trace.priya.total} prompt={trace.priya.prompts[0].text} rows={trace.priya.rows} />
        <Side name={trace.daniel.name} total={trace.daniel.total} prompt={trace.daniel.firstPrompt} rows={trace.daniel.rows} />
      </div>
    </section>
  );
}
