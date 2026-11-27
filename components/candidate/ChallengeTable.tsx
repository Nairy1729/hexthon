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
    <div className="border border-border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Challenge</TableHead>
            <TableHead>Difficulty</TableHead>
            <TableHead>Languages</TableHead>
            <TableHead className="text-right">Time limit</TableHead>
            <TableHead className="text-right">Token budget</TableHead>
            <TableHead className="text-right">Tests</TableHead>
            <TableHead className="w-0">
              <span className="sr-only">Action</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {challenges.map((challenge) => (
            <TableRow key={challenge.id} className="h-11">
              <TableCell className="max-w-md py-1">
                <div className="font-medium">{challenge.title}</div>
                {challenge.summary ? (
                  <div className="truncate text-xs text-muted-foreground" title={challenge.summary}>
                    {challenge.summary}
                  </div>
                ) : null}
              </TableCell>
              <TableCell className="py-1">
                <Badge variant={DIFFICULTY[challenge.difficulty]}>{challenge.difficulty}</Badge>
              </TableCell>
              <TableCell className="py-1">
                <div className="flex gap-1">
                  {challenge.languages.map((language) => (
                    <Badge key={language} variant="secondary">
                      {language}
                    </Badge>
                  ))}
                </div>
              </TableCell>
              <TableCell className="py-1 text-right font-mono text-xs">
                {challenge.timeLimitMin} min
              </TableCell>
              <TableCell className="py-1 text-right font-mono text-xs">
                {challenge.tokenBudget.toLocaleString("en-US")}
              </TableCell>
              <TableCell className="py-1 text-right font-mono text-xs whitespace-nowrap">
                {challenge.publicTestCount} public · {challenge.hiddenTestCount} hidden
              </TableCell>
              <TableCell className="py-1 text-right">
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