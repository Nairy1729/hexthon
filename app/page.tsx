import { HealthPill } from "@/components/shell/HealthPill";
import { ThemeToggle } from "@/components/shell/ThemeToggle";
import { PersonaCard } from "@/components/landing/PersonaCard";
import { describeExecutor } from "@/lib/execution";
import { modeLabel } from "@/lib/ai/providers";
import { getLandingStats } from "@/lib/landing/stats";

export const dynamic = "force-dynamic";

function safeModeLabel(): string {
  try {
    return modeLabel();
  } catch {
    return "AI provider not configured";
  }
}

export default async function LandingPage() {
  const stats = await getLandingStats();
  const num = (value: number | undefined) => (value === undefined ? "-" : String(value));
  const executor = describeExecutor().kind === "piston" ? "Piston executor" : "Local executor";

  const steps = [
    { n: "01", title: "Prompt the assistant", figure: `${num(stats?.testsPerChallenge)} tests per challenge` },
    { n: "02", title: "Run public and hidden tests", figure: `${num(stats?.publishedChallenges)} published challenges` },
    { n: "03", title: "Fix an injected defect", figure: `${num(stats?.defectTemplateKeys)} defect templates` },
    { n: "04", title: "Receive an evidence-backed scorecard", figure: `${num(stats?.scoredCriteria)} scored criteria` },
  ];

  return (
    <main className="mx-auto flex h-dvh max-w-5xl flex-col px-6">
      <header className="flex h-12 shrink-0 items-center justify-between">
        <span className="text-sm font-semibold tracking-tight">Verdict</span>
        <ThemeToggle />
      </header>

      <section className="flex flex-1 flex-col justify-center gap-8">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight">Verdict</h1>
          <p className="max-w-2xl text-base text-muted-foreground">
            Coding assessment that scores how candidates prompt, iterate, and debug with AI — not just whether the
            tests pass.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-4">
          <PersonaCard
            persona="candidate"
            title="Candidate"
            description="Solve a timed challenge with an AI assistant, then fix a defect it did not warn you about."
            stat={num(stats?.publishedChallenges)}
            statLabel="published challenges"
            action="Take a timed challenge"
          />
          <PersonaCard
            persona="evaluator"
            title="Evaluator"
            description="Review scorecards with evidence, compare candidates side by side, and export to Excel."
            stat={num(stats?.scoredSessions)}
            statLabel="scored sessions"
            action="Review scorecards"
          />
          <PersonaCard
            persona="admin"
            title="Admin"
            description="Write the statement, tests and reference solution, then preview the defects candidates will face."
            stat={num(stats?.bugTemplates)}
            statLabel="bug templates"
            action="Author challenges"
          />
        </div>

        <ol className="grid grid-cols-4 gap-4 border-t border-border pt-6">
          {steps.map((step) => (
            <li key={step.n} className="flex flex-col gap-1">
              <span className="font-mono text-sm text-muted-foreground">{step.n}</span>
              <span className="text-sm font-medium">{step.title}</span>
              <span className="font-mono text-xs text-muted-foreground">{step.figure}</span>
            </li>
          ))}
        </ol>
      </section>

      <footer className="flex h-12 shrink-0 items-center justify-between border-t border-border">
        <HealthPill />
        <span className="font-mono text-xs text-muted-foreground">
          {safeModeLabel()} · {executor}
        </span>
      </footer>
    </main>
  );
}
