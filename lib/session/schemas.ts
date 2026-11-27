import { z } from "zod";

export const languageSchema = z.enum(["python", "javascript"]);

const emailSchema = z.email();

export const startSessionSchema = z.object({
  challengeId: z.uuid("Choose a challenge."),
  candidateName: z
    .string()
    .trim()
    .min(2, "Enter a name of 2 to 60 characters.")
    .max(60, "Enter a name of 2 to 60 characters."),
  candidateEmail: z
    .string()
    .trim()
    .max(254, "Enter an email of at most 254 characters.")
    .refine(
      (value) => value === "" || emailSchema.safeParse(value).success,
      "Enter a valid email address, or leave it blank.",
    ),
  language: languageSchema,
});

export type StartSessionInput = z.infer<typeof startSessionSchema>;

export const MAX_CODE_CHARS = 100_000;

export const saveCodeSchema = z.object({
  sessionId: z.uuid(),
  code: z.string().max(MAX_CODE_CHARS),
});

export const clientIntegrityEventSchema = z.object({
  sessionId: z.uuid(),
  type: z.enum(["paste", "tab_blur", "tab_focus"]),
  metadata: z
    .object({ chars: z.number().int().nonnegative().optional() })
    .optional(),
});

export const generateBodySchema = z.object({
  prompt: z
    .string()
    .trim()
    .min(1, "Enter a prompt.")
    .max(8000, "Prompts are limited to 8,000 characters."),
  /** The editor's current code, sent to the model as context. */
  code: z.string().max(MAX_CODE_CHARS).optional(),
  /** Efficiency hints the composer showed for this prompt, with whether each was accepted. */
  hints: z
    .array(
      z.object({
        code: z.enum([
          "statement_repeat",
          "code_paste",
          "near_duplicate",
          "vague",
          "oversized",
        ]),
        severity: z.enum(["info", "warn"]),
        estimatedWaste: z.number().int().nonnegative().max(1_000_000),
        accepted: z.boolean(),
      }),
    )
    .max(5)
    .optional(),
  /** Admin only: overrides TOKEN_TECHNIQUES for this request. Ignored for other personas. */
  techniqueFlags: z
    .object({
      stable_prefix: z.boolean().optional(),
      code_elision: z.boolean().optional(),
      rolling_summary: z.boolean().optional(),
      diff_context: z.boolean().optional(),
    })
    .optional(),
});
export type GenerateBody = z.infer<typeof generateBodySchema>;

/** Run requests carry at most 50 KB of code. */
export const MAX_RUN_CODE_BYTES = 50 * 1024;

export const runBodySchema = z.object({ code: z.string() });

export const sessionIdParamSchema = z.uuid();

/** Phases in which the workspace is read-only. */
export const CLOSED_PHASES = ["submitted", "expired"] as const;

export function isClosedPhase(phase: string): boolean {
  return (CLOSED_PHASES as readonly string[]).includes(phase);
}
