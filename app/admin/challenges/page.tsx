import { ChallengesTable } from "@/components/admin/ChallengesTable";
import { PageHeader } from "@/components/shell/PageHeader";
import { listAdminChallenges } from "@/lib/admin/queries";

export const dynamic = "force-dynamic";

export default async function AdminChallengesPage() {
  const rows = await listAdminChallenges();
  return (
    <main>
      <PageHeader
        title="Challenges"
        description="Edit statements, tests, reference solutions, bug templates, and rubric weights. Only published challenges appear to candidates."
      />
      <ChallengesTable initialRows={rows} />
    </main>
  );
}
