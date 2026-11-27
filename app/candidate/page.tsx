import { ChallengeTable } from "@/components/candidate/ChallengeTable";
import { EmptyState } from "@/components/shell/EmptyState";
import { PageHeader } from "@/components/shell/PageHeader";
import { listPublishedChallenges } from "@/lib/session/queries";

export const dynamic = "force-dynamic";

export default async function CandidateChallengesPage() {
  const challenges = await listPublishedChallenges();

  return (
    <main>
      <PageHeader
        title="Available challenges"
        description={`${challenges.length} published ${challenges.length === 1 ? "challenge" : "challenges"}. Each session is timed and has its own token budget.`}
      />
      <div className="px-4 py-4">
        {challenges.length === 0 ? (
          <EmptyState
            title="0 published challenges"
            description="No published challenges are available. An admin must publish one before a session can start."
          />
        ) : (
          <ChallengeTable challenges={challenges} />
        )}
      </div>
    </main>
  );
}
