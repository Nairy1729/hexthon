import type { ReactNode } from "react";
import type { LandingStats } from "@/lib/landing/stats";

const ICON = {
  className: "size-5 text-primary",
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

const PromptIcon = () => (
  <svg {...ICON}>
    <path d="M4 5h16v11H9l-5 4z" />
    <path d="M8 9h8M8 12h5" />
  </svg>
);
const TestsIcon = () => (
  <svg {...ICON}>
    <rect x="4" y="4" width="16" height="16" rx="2" />
    <path d="M8 9l1.5 1.5L12 8M8 15l1.5 1.5L12 14M14 9h3M14 15h3" />
  </svg>
);
const DefectIcon = () => (
  <svg {...ICON}>
    <path d="M4 8h9M4 16h9" />
    <path d="M16 6l4 4m0-4l-4 4" />
    <path d="M16 15l1.5 1.5L20 14" />
  </svg>
);
const ScorecardIcon = () => (
  <svg {...ICON}>
    <path d="M4 20V4m0 16h16" />
    <path d="M8 16v-4M12 16V8M16 16v-6" />
  </svg>
);

/** Modern "How it works": elevated interactive cards with glowing icons */
export function HowItWorks({ stats }: { stats: LandingStats | null }) {
  const num = (value: number | undefined) => (value === undefined ? "-" : String(value));
  const steps: Array<{ n: string; title: string; figure: string; icon: ReactNode }> = [
    { n: "01", title: "Prompt the assistant", figure: `${num(stats?.testsPerChallenge)} tests per challenge`, icon: <PromptIcon /> },
    { n: "02", title: "Run public and hidden tests", figure: `${num(stats?.publishedChallenges)} published challenges`, icon: <TestsIcon /> },
    { n: "03", title: "Fix an injected defect", figure: `${num(stats?.defectTemplateKeys)} defect templates`, icon: <DefectIcon /> },
    { n: "04", title: "Evidence-backed scorecard", figure: `${num(stats?.scoredCriteria)} scored criteria`, icon: <ScorecardIcon /> },
  ];
  return (
    <section aria-labelledby="how-it-works" className="flex flex-col gap-8 border-t border-border/80 py-20">
      <div className="flex flex-col gap-2">
        <span className="font-mono text-xs font-semibold uppercase tracking-wider text-primary">Methodology</span>
        <h2 id="how-it-works" className="text-2xl font-bold tracking-tight sm:text-3xl">
          Four-stage assessment pipeline
        </h2>
      </div>
      <ol className="grid gap-6 sm:grid-cols-2 min-[1100px]:grid-cols-4">
        {steps.map((step) => (
          <li
            key={step.n}
            className="group relative flex flex-col gap-4 rounded-xl border border-border/80 bg-card/60 p-6 backdrop-blur-sm transition-all duration-300 hover:-translate-y-1 hover:border-primary/40 hover:shadow-lg hover:shadow-primary/5"
          >
            <div className="flex items-center justify-between">
              <span className="flex size-7 items-center justify-center rounded-full border border-border bg-surface-2 font-mono text-xs font-semibold text-muted-foreground group-hover:border-primary/30 group-hover:text-primary">
                {step.n}
              </span>
              <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary transition-transform group-hover:scale-110">
                {step.icon}
              </div>
            </div>
            <div className="flex flex-col gap-1.5 pt-1">
              <h3 className="text-base font-semibold text-foreground group-hover:text-primary transition-colors">
                {step.title}
              </h3>
              <p className="font-mono text-xs text-muted-foreground">{step.figure}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
