import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ChallengeListItem } from "@/lib/session/queries";
import { StartChallengeDialog } from "./StartChallengeDialog";

const DIFFICULTY: Record<ChallengeListItem["difficulty"], "pass" | "warn" | "fail"> = {
  easy: "pass",
  medium: "warn",
  hard: "fail",
};

export function ChallengeTable({
  challenges,
}: {
  challenges: ChallengeListItem[];
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-border/80 bg-card/90 shadow-sm backdrop-blur-xs">
      <Table>
        <TableHeader className="bg-surface-2/60">
          <TableRow className="hover:bg-transparent">
            <TableHead className="font-semibold text-foreground">Challenge</TableHead>
            <TableHead className="font-semibold text-foreground">Difficulty</TableHead>
            <TableHead className="font-semibold text-foreground">Languages</TableHead>
            <TableHead className="text-right font-semibold text-foreground">Time limit</TableHead>
            <TableHead className="text-right font-semibold text-foreground">Token budget</TableHead>
            <TableHead className="text-right font-semibold text-foreground">Test suite</TableHead>
            <TableHead className="w-0">
              <span className="sr-only">Action</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {challenges.map((challenge) => (
            <TableRow key={challenge.id} className="h-14 transition-colors hover:bg-surface-2/40">
              <TableCell className="max-w-md py-2">
                <div className="font-semibold text-foreground">{challenge.title}</div>
                {challenge.summary ? (
                  <div className="truncate font-mono text-xs text-muted-foreground" title={challenge.summary}>
                    {challenge.summary}
                  </div>
                ) : null}
              </TableCell>
              <TableCell className="py-2">
                <Badge variant={DIFFICULTY[challenge.difficulty]} className="rounded-full px-2 py-0.5 text-xs capitalize">
                  {challenge.difficulty}
                </Badge>
              </TableCell>
              <TableCell className="py-2">
                <div className="flex gap-1.5">
                  {challenge.languages.map((language) => (
                    <Badge key={language} variant="outline" className="rounded-md font-mono text-xs">
                      {language}
                    </Badge>
                  ))}
                </div>
              </TableCell>
              <TableCell className="py-2 text-right font-mono text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{challenge.timeLimitMin}</span> min
              </TableCell>
              <TableCell className="py-2 text-right font-mono text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{challenge.tokenBudget.toLocaleString("en-US")}</span> tokens
              </TableCell>
              <TableCell className="py-2 text-right font-mono text-xs whitespace-nowrap text-muted-foreground">
                <span className="text-foreground">{challenge.publicTestCount}</span> public ·{" "}
                <span className="text-foreground">{challenge.hiddenTestCount}</span> hidden
              </TableCell>
              <TableCell className="py-2 text-right pr-4">
                <StartChallengeDialog
                  challengeId={challenge.id}
                  title={challenge.title}
                  languages={challenge.languages}
                  timeLimitMin={challenge.timeLimitMin}
                  tokenBudget={challenge.tokenBudget}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
