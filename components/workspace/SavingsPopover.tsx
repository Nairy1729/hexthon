"use client";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TECHNIQUE_LEGEND } from "@/lib/tokens/legend";
import type { TokenStats } from "@/lib/tokens/ledger";
import { int } from "@/lib/tokens/meter";
import { TECHNIQUE_KEYS } from "@/lib/tokens/types";

/** Per-turn raw, sent, cached and saved counts, plus one line per technique. */
export function SavingsPopover({ stats }: { stats: TokenStats }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="xs" className="h-5 px-1.5 text-xs">
          Details
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label="Token savings" align="end" className="w-[26rem] max-w-[calc(100vw-1rem)] p-3">
        <div className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold">Token savings</h3>
            <span className="font-mono text-xs text-muted-foreground">
              gross {int(stats.savedGross)} − overhead {int(stats.optimizerOverhead)} = net{" "}
              {int(stats.savedNet)}
            </span>
          </div>
          {stats.perTurn.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No turns yet. Raw and sent counts per turn appear after your first prompt.
            </p>
          ) : (
            <Table className="text-xs">
              <TableHeader>
                <TableRow>
                  <TableHead>Turn</TableHead>
                  <TableHead className="text-right">Raw</TableHead>
                  <TableHead className="text-right">Sent</TableHead>
                  <TableHead className="text-right">Cached</TableHead>
                  <TableHead className="text-right">Saved</TableHead>
                  <TableHead>Techniques</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {stats.perTurn.map((turn) => (
                  <TableRow key={turn.turnIndex}>
                    <TableCell className="font-mono">{turn.turnIndex + 1}</TableCell>
                    <TableCell className="text-right font-mono">{int(turn.raw)}</TableCell>
                    <TableCell className="text-right font-mono">{int(turn.sent)}</TableCell>
                    <TableCell className="text-right font-mono">{int(turn.cached)}</TableCell>
                    <TableCell className="text-right font-mono">{int(turn.saved)}</TableCell>
                    <TableCell className="whitespace-normal font-mono text-muted-foreground">
                      {turn.techniques.length > 0 ? turn.techniques.join(", ") : "none"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          <ul className="flex flex-col gap-1 border-t border-border pt-2">
            {TECHNIQUE_KEYS.map((key) => (
              <li key={key} className="text-xs text-muted-foreground">
                <span className="font-mono text-foreground">{key}</span> — {TECHNIQUE_LEGEND[key]}
              </li>
            ))}
          </ul>
        </div>
      </PopoverContent>
    </Popover>
  );
}
