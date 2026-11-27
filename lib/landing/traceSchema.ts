import { z } from "zod";

/**
 * The real session the landing page replays. Written by `pnpm landing:trace`
 * from the Priya Natarajan and Daniel Okafor synthetic sessions, then read by
 * `lib/landing/trace.ts`. It carries test names, never the defect template.
 */
const criterionRow = z.object({
  label: z.string().min(1),
  points: z.number().int().min(0),
  max: z.number().int().positive(),
  evidence: z.string().min(1),
});

const component = z.object({
  key: z.enum(["prompt_quality", "prompt_improvement", "test_cases", "debug_test_cases"]),
  label: z.string().min(1),
  score: z.number().int().min(0),
  max: z.number().int().positive(),
});

const testRow = z.object({ name: z.string().min(1), visibility: z.enum(["public", "hidden"]) });

export const traceSchema = z.object({
  challenge: z.object({ title: z.string().min(1), slug: z.string().min(1), language: z.enum(["python", "javascript"]) }),
  priya: z.object({
    name: z.string().min(1),
    prompts: z.array(z.object({ text: z.string().min(1), promptTokens: z.number().int(), completionTokens: z.number().int() })).length(2),
    tests: z.array(testRow).length(8),
    /** Names of the tests the injection baseline run failed. */
    baselineFailing: z.array(z.string().min(1)).min(1),
    tokenBudget: z.number().int().positive(),
    /** Billed tokens per turn, in order. */
    tokensPerTurn: z.array(z.number().int()).length(2),
    total: z.number().int(),
    components: z.array(component).length(4),
    evidence: z.object({ componentKey: component.shape.key, label: z.string().min(1), evidence: z.string().min(1) }),
    code: z.object({
      /** A few lines of the generated function. */
      generated: z.array(z.string()).min(2),
      /** The same lines after the fix. */
      fixed: z.array(z.string()).min(2),
    }),
    /** The defect as the replay shows it: two lines, from the first difference between the pre-injection code and the baseline. */
    diff: z.object({
      lines: z.array(z.object({ kind: z.enum(["remove", "add", "context"]), text: z.string() })).length(2),
      /** Index in `code.generated` of the line the defect changes. */
      defectLine: z.number().int().min(0),
    }),
    /** Three heuristic Prompt Quality rows from the scorecard. */
    rows: z.array(criterionRow).length(3),
  }),
  daniel: z.object({
    name: z.string().min(1),
    total: z.number().int(),
    firstPrompt: z.string().min(1),
    rows: z.array(criterionRow).length(3),
  }),
});

export type Trace = z.infer<typeof traceSchema>;
export type TraceComponent = Trace["priya"]["components"][number];

