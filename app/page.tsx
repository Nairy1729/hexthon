import { setPersona } from "@/app/actions/persona";
import { Ambient } from "@/components/landing/Ambient";
import { CompareSection } from "@/components/landing/CompareSection";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { SessionTrace } from "@/components/landing/SessionTrace";
import { StatsLine } from "@/components/landing/StatsLine";
import { Logo } from "@/components/brand/Logo";
import { HealthPill } from "@/components/shell/HealthPill";
import { ThemeToggle } from "@/components/shell/ThemeToggle";
import { Button } from "@/components/ui/button";
import { modeLabel } from "@/lib/ai/providers";
import { describeExecutor } from "@/lib/execution";
import { getDemoCompareIds, getLandingStats, toPublicStats } from "@/lib/landing/stats";
import { loadTrace } from "@/lib/landing/trace";
import pkg from "../package.json";

export const dynamic = "force-dynamic";

function safeModeLabel(): string {
  try {
    return modeLabel();
  } catch {
    return "AI provider not configured";
  }
}

export default async function LandingPage({ searchParams }: { searchParams: Promise<{ trace?: string | string[] }> }) {
  const { trace: traceParam } = await searchParams;
  const finalFrame = traceParam === "final";
  const [stats, ids] = await Promise.all([getLandingStats(), getDemoCompareIds()]);
  const trace = loadTrace();
  const executor = describeExecutor().kind === "piston" ? "Piston executor" : "Local executor";

  return (
    <main className="relative isolate">
      <Ambient />
      <div className="mx-auto w-full max-w-[1280px] px-6">
        <header className="flex h-12 items-center justify-between">
          <Logo />
          <ThemeToggle />
        </header>

        <section className="grid min-h-[calc(100dvh-3rem)] items-center gap-12 py-8 min-[1100px]:grid-cols-[5fr_7fr]">
          <div className="flex min-w-0 flex-col gap-6">
            <p className="font-mono text-xs tracking-wide text-muted-foreground uppercase">AI-assisted coding assessment</p>
            <h1 className="text-[40px] leading-[1.05] font-semibold tracking-tight min-[1100px]:text-[56px]">
              Score how candidates think with AI, not just whether tests pass.
            </h1>
            <p className="max-w-[44ch] text-lg text-muted-foreground">
              Candidates prompt an assistant, then debug a defect it never warned them about; every point on the scorecard cites its evidence.
            </p>
            <div className="flex flex-wrap gap-3">
              <form action={setPersona.bind(null, "candidate")}>
                <Button type="submit" size="lg">
                  Start a challenge
                </Button>
              </form>
              <form action={setPersona.bind(null, "evaluator")}>
                <Button type="submit" size="lg" variant="outline">
                  Open evaluator demo
                </Button>
              </form>
            </div>
            <StatsLine stats={stats ? toPublicStats(stats) : null} />
          </div>

          <div className="flex min-w-0 justify-center min-[1100px]:justify-end">
            <SessionTrace challenge={trace.challenge} session={trace.priya} final={finalFrame} />
          </div>
        </section>

        <HowItWorks stats={stats} />
        <CompareSection trace={trace} ids={ids} />

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-4">
          <Logo />
          <span className="font-mono text-xs text-muted-foreground">
            {safeModeLabel()} · {executor}
          </span>
          <span className="flex items-center gap-3">
            <HealthPill />
            <span className="font-mono text-xs text-muted-foreground">v{pkg.version}</span>
          </span>
        </footer>
      </div>
    </main>
  );
}
