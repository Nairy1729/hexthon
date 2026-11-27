import { EmptyState } from "@/components/shell/EmptyState";
import { PageHeader } from "@/components/shell/PageHeader";

export default function ShareNotFound() {
  return (
    <main>
      <PageHeader title="Shared scorecard" description="A read-only scorecard shared by an evaluator." />
      <div className="px-4 py-4">
        <EmptyState
          title="This link is no longer valid"
          description="Share links expire 7 days after they are created, and an evaluator can revoke one at any time. Ask the sender for a new link."
        />
      </div>
    </main>
  );
}