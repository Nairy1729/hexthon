import { readFile } from "node:fs/promises";
import path from "node:path";
import { Markdown } from "@/components/workspace/Markdown";

export const dynamic = "force-static";

export const metadata = { title: "Scoring · Verdict" };

export default async function ScoringDocsPage() {
  const source = await readFile(path.join(process.cwd(), "docs", "SCORING.md"), "utf8");
  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <Markdown anchors>{source}</Markdown>
    </main>
  );
}
