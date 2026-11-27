import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function MarketingPage() {
  return (
    <main className="flex flex-col gap-4 px-4 py-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-base font-semibold tracking-tight">Verdict</h1>
        <p className="max-w-xl text-sm text-muted-foreground">
          Measure how well developers build software with an AI assistant, and
          how efficiently they use tokens.
        </p>
      </div>
      <div className="flex gap-2">
        <Button asChild>
          <Link href="/admin">Open admin</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/candidate">Open candidate</Link>
        </Button>
      </div>
    </main>
  );
}
