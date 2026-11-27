import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { EvaluatorSections } from "@/lib/scoring/view";
import { formatDurationSec } from "@/lib/session/summary";

/** Evaluator only: every integrity event with its time and metadata, plus a count per type. */
export function IntegrityLog({ integrity }: { integrity: EvaluatorSections["integrity"] }) {
  const counts = Object.entries(integrity.counts).filter(([type]) => type !== "autosave");
  return (
    <section aria-labelledby="integrity-log" className="flex flex-col gap-2">
      <h2 id="integrity-log" className="text-sm font-medium">
        Integrity log
      </h2>
      {integrity.events.length === 0 ? (
        <p className="border border-border px-3 py-3 text-sm text-muted-foreground">
          No integrity events were recorded for this session.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-1">
            {counts.map(([type, count]) => (
              <Badge key={type} variant="outline" className="font-mono">
                {type} × {count}
              </Badge>
            ))}
          </div>
          <div className="border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-40">Type</TableHead>
                  <TableHead className="w-20">Time</TableHead>
                  <TableHead>Metadata</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {integrity.events.map((event) => (
                  <TableRow key={event.id}>
                    <TableCell className="font-mono text-xs">{event.type}</TableCell>
                    <TableCell className="font-mono text-xs">{formatDurationSec(event.offsetSec)}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {event.summary === "" ? "none" : event.summary}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </section>
  );
}