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

export function ChallengeTable({
  challenges,
}: {
  challenges: ChallengeListItem[];
}) {
  return (
    <div className="border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Challenge</TableHead>
            <TableHead>Difficulty</TableHead>
            <TableHead>Languages</TableHead>
            <TableHead className="text-right">Time limit</TableHead>
            <TableHead className="text-right">Token budget</TableHead>
            <TableHead className="text-right">Tests</TableHead>
            <TableHead className="w-0" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {challenges.map((challenge) => (
            <TableRow key={challenge.id}>
              <TableCell className="font-medium">{challenge.title}</TableCell>
              <TableCell>
                <Badge variant="outline" className="capitalize">
                  {challenge.difficulty}
                </Badge>
              </TableCell>
              <TableCell>
                <div className="flex gap-1">
                  {challenge.languages.map((language) => (
                    <Badge key={language} variant="secondary" className="font-mono">
                      {language}
                    </Badge>
                  ))}
                </div>
              </TableCell>
              <TableCell className="text-right font-mono text-xs">
                {challenge.timeLimitMin} min
              </TableCell>
              <TableCell className="text-right font-mono text-xs">
                {challenge.tokenBudget.toLocaleString("en-US")}
              </TableCell>
              <TableCell className="text-right font-mono text-xs">
                {challenge.publicTestCount} public / {challenge.hiddenTestCount} hidden
              </TableCell>
              <TableCell className="text-right">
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
