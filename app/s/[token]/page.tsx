import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ScorecardContent } from "@/components/scorecard/ScorecardContent";
import { ThemeToggle } from "@/components/shell/ThemeToggle";
import { viewSharedScorecard } from "@/lib/share/service";

export const dynamic = "force-dynamic";

// A shared scorecard is not for search engines or link previews.
export const metadata: Metadata = {
  title: "Verdict scorecard",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/**
 * The candidate's redacted scorecard, reachable without a persona cookie. The
 * token is the only credential: an unknown, revoked, expired or malformed one
 * is the same 404. The token is never logged or rendered back into the page.
 */
export default async function SharedScorecardPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const view = await viewSharedScorecard(token);
  if (!view) notFound();

  return (
    <main>
      <header className="flex h-12 items-center justify-between border-b border-border px-4 print:hidden">
        <span className="text-sm font-semibold tracking-tight">Verdict</span>
        <div className="flex items-center gap-3">
          <span className="font-mono text-xs text-muted-foreground">Shared scorecard, read only</span>
          <ThemeToggle />
        </div>
      </header>
      <ScorecardContent view={view} />
    </main>
  );
}
