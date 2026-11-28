import { ArrowRight, Sparkles } from "lucide-react";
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
        <header className="flex h-16 items-center justify-between border-b border-border/40">
          <Logo />
          <div className="flex items-center gap-3">
            <HealthPill />
            <ThemeToggle />
          </div>
        </header>

        <section className="grid min-h-[calc(100dvh-4rem)] items-center gap-12 py-12 min-[1100px]:grid-cols-[5fr_7fr]">
          <div className="flex min-w-0 flex-col gap-6">
            <div className="inline-flex w-fit items-center gap-2 rounded-full border border-primary/30 bg-gradient-to-r from-primary/15 via-primary/5 to-transparent px-3.5 py-1 text-xs font-semibold text-primary shadow-2xs backdrop-blur-md">
              <span className="relative flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-75"></span>
                <span className="relative inline-flex size-2 rounded-full bg-primary"></span>
              </span>
              <span>VERDICT · AUTONOMOUS AI BENCHMARKING ENGINE</span>
            </div>
            <h1 className="text-[44px] leading-[1.08] font-bold tracking-tight min-[1100px]:text-[60px]">
              Evaluate how developers <span className="gradient-text">think with AI</span>, not just raw syntax.
            </h1>
            <p className="max-w-[46ch] text-lg text-muted-foreground leading-relaxed">
              Candidates prompt an integrated AI assistant, optimize tokens, and debug hidden injected defects; every point on the scorecard cites explainable evidence.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <form action={setPersona.bind(null, "candidate")}>
                <Button type="submit" size="lg" className="h-11 gap-2 gradient-accent px-5 font-semibold text-primary-foreground shadow-lg shadow-primary/25 transition-all hover:scale-[1.02] hover:shadow-xl hover:shadow-primary/40 active:scale-95">
                  Start a challenge
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>
              <form action={setPersona.bind(null, "evaluator")}>
                <Button type="submit" size="lg" variant="outline" className="h-11 gap-2 border-border/80 bg-background/50 px-5 font-semibold shadow-2xs backdrop-blur-xs transition-all hover:border-primary/40 hover:bg-muted/30 active:scale-95">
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
