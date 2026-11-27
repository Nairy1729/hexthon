import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { JsonValue } from "@/lib/db/schema";
import type { HiddenDetails, HiddenTestRow } from "@/lib/scoring/view";

const STATUS_CLASS: Record<HiddenTestRow["status"], string> = {
  passed: "border-pass text-pass",
  failed: "border-fail text-fail",
  error: "border-fail text-fail",
  timed_out: "border-warn text-warn-ink",
};

function show(value: JsonValue): string {
  const text = typeof value === "string" ? JSON.stringify(value) : JSON.stringify(value) ?? "null";
  return text.length > 80 ? `${text.slice(0, 80)}…` : text;
}

/** Evaluator only: hidden test names, expected values, and what the code returned. */
export function HiddenTestsTable({ details }: { details: HiddenDetails[] }) {
  return (
    <section aria-labelledby="hidden-tests" className="flex flex-col gap-3">
      <h2 id="hidden-tests" className="text-sm font-medium">
        Hidden test details
      </h2>
      {details.length === 0 ? (
        <p className="border border-border px-3 py-3 text-sm text-muted-foreground">
          No test run recorded for this session, so there are no hidden test results to show.
        </p>
      ) : (
        details.map((detail) => (
          <div key={detail.label} className="flex flex-col gap-1">
            <p className="font-mono text-xs text-muted-foreground">
              {detail.label} · {detail.passedCount} of {detail.totalCount} tests passed
            </p>
            <div className="border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Test</TableHead>
                    <TableHead className="w-16">Weight</TableHead>
                    <TableHead>Expected</TableHead>
                    <TableHead>Actual</TableHead>
                    <TableHead className="w-24">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {detail.rows.map((row) => (
                    <TableRow key={row.name}>
                      <TableCell className="font-mono text-xs">{row.name}</TableCell>
                      <TableCell className="font-mono text-xs">{row.weight}</TableCell>
                      <TableCell className="font-mono text-xs">{show(row.expected)}</TableCell>
                      <TableCell className="font-mono text-xs">
                        {row.passed ? show(row.actual) : row.stderr ? row.stderr.split("\n").pop() : show(row.actual)}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={STATUS_CLASS[row.status]}>
                          {row.status.replace("_", " ")}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        ))
      )}
    </section>
  );
}