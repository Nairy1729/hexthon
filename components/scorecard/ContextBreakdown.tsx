import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ContextBreakdown as Breakdown, TokenTurnStats } from "@/lib/db/schema";
import { int } from "@/lib/tokens/meter";

const SECTIONS = ["system", "summary", "history", "code", "prompt"] as const;

function Row({ section, sent, raw }: { section: string; sent: number; raw: number }) {
  return (
    <TableRow>
      <TableCell className="font-mono">{section}</TableCell>
      <TableCell className="text-right font-mono">{int(sent)}</TableCell>
      <TableCell className="text-right font-mono">{int(raw)}</TableCell>
      <TableCell className="text-right font-mono text-muted-foreground">
        {raw > 0 ? `${Math.round((sent / raw) * 100)}%` : "–"}
      </TableCell>
    </TableRow>
  );
}

function value(breakdown: Breakdown | null | undefined, key: keyof Breakdown): number {
  return breakdown?.[key] ?? 0;
}

/** Evaluator only: what each request was made of, sent against the naive request. */
export function ContextBreakdown({ perTurn }: { perTurn: TokenTurnStats[] }) {
  const detailed = perTurn.filter((turn) => turn.breakdown);
  return (
    <section aria-labelledby="context-breakdown" className="flex flex-col gap-2">
      <h2 id="context-breakdown" className="text-sm font-medium">
        Context breakdown
      </h2>
      {detailed.length === 0 ? (
        <p className="border border-border px-3 py-3 text-sm text-muted-foreground">
          No per-turn breakdown was stored for this session. Scorecards computed before the token
          optimizer do not carry one.
        </p>
      ) : (
        <Accordion type="multiple" className="border border-border">
          {detailed.map((turn) => (
            <AccordionItem key={turn.turnIndex} value={`turn-${turn.turnIndex}`} className="px-3">
              <AccordionTrigger className="text-xs">
                <span className="flex w-full items-baseline justify-between gap-2 pr-2">
                  <span className="font-mono">Turn {turn.turnIndex + 1}</span>
                  <span className="font-mono text-muted-foreground">
                    sent {int(turn.sent)} · raw {int(turn.raw)} · saved {int(turn.saved)}
                  </span>
                </span>
              </AccordionTrigger>
              <AccordionContent>
                <Table className="text-xs">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Section</TableHead>
                      <TableHead className="text-right">Sent</TableHead>
                      <TableHead className="text-right">Raw</TableHead>
                      <TableHead className="text-right">Sent / raw</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {SECTIONS.map((section) => (
                      <Row
                        key={section}
                        section={section}
                        sent={value(turn.breakdown?.sent, section)}
                        raw={value(turn.breakdown?.raw, section)}
                      />
                    ))}
                    <Row
                      section="total"
                      sent={value(turn.breakdown?.sent, "total")}
                      raw={value(turn.breakdown?.raw, "total")}
                    />
                  </TableBody>
                </Table>
                <p className="pt-2 font-mono text-xs text-muted-foreground">
                  {turn.techniques.length > 0 ? turn.techniques.join(", ") : "no techniques applied"}
                </p>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      )}
    </section>
  );
}
