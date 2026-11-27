import Link from "next/link";
import { EmptyState } from "@/components/shell/EmptyState";
import { PageHeader } from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";

export default function SessionNotFound() {
  return (
    <main>
      <PageHeader title="Scorecard" description="Explainable scores and token analytics for a session." />
      <div className="flex flex-col gap-4 px-4 py-4">
        <EmptyState
          title="Session not found"
          description="No session has this id. Check that the id is a full UUID copied from the session URL."
        />
        <Button asChild variant="outline" size="sm" className="w-fit">
          <Link href="/evaluator">Back to evaluator home</Link>
        </Button>
      </div>
    </main>
  );
}