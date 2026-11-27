import type { ReactNode } from "react";
import type { LandingStats } from "@/lib/landing/stats";

const ICON = {
  className: "size-6 text-foreground",
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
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

/** "How it works": four steps, each with one number read from the seeded data. */
export function HowItWorks({ stats }: { stats: LandingStats | null }) {
  const num = (value: number | undefined) => (value === undefined ? "-" : String(value));
  const steps: Array<{ n: string; title: string; figure: string; icon: ReactNode }> = [
    { n: "01", title: "Prompt the assistant", figure: `${num(stats?.testsPerChallenge)} tests per challenge`, icon: <PromptIcon /> },
    { n: "02", title: "Run public and hidden tests", figure: `${num(stats?.publishedChallenges)} published challenges`, icon: <TestsIcon /> },
    { n: "03", title: "Fix an injected defect", figure: `${num(stats?.defectTemplateKeys)} defect templates`, icon: <DefectIcon /> },
    { n: "04", title: "Receive an evidence-backed scorecard", figure: `${num(stats?.scoredCriteria)} scored criteria`, icon: <ScorecardIcon /> },
  ];
  return (
    <section aria-labelledby="how-it-works" className="flex flex-col gap-6 border-t border-border py-16">
      <h2 id="how-it-works" className="text-lg font-semibold tracking-tight">
        How it works
      </h2>
      <ol className="grid gap-6 sm:grid-cols-2 min-[1100px]:grid-cols-4">
        {steps.map((step) => (
          <li key={step.n} className="flex flex-col gap-2 border-t border-border pt-4">
            <div className="flex items-center justify-between">
              <span className="font-mono text-sm text-muted-foreground">{step.n}</span>
              {step.icon}
            </div>
            <span className="text-sm font-medium">{step.title}</span>
            <span className="font-mono text-xs text-muted-foreground">{step.figure}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
