import Link from "next/link";
import { EmptyState } from "@/components/shell/EmptyState";
import { PageHeader } from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main>
      <PageHeader title="Page not found" description="The address does not match any Verdict route." />
      <div className="flex flex-col gap-4 px-4 py-4">
        <EmptyState
          title="404: nothing at this address"
          description="Check the URL, or use the command palette (Ctrl+K) to jump to a page or a session."
        />
        <Button asChild variant="outline" size="sm" className="w-fit">
          <Link href="/">Back to landing</Link>
        </Button>
      </div>
    </main>
  );
}