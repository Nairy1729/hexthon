import { z } from "zod";
import { TECHNIQUE_KEYS } from "@/lib/tokens/types";

/**
 * Boot-time validation of every environment variable Verdict reads. One
 * readable block on failure instead of an error from deep inside a request.
 * Pure: `validateEnv` takes the environment as an argument.
 */
type Env = Record<string, string | undefined>;

const boolish = z
  .string()
  .trim()
  .toLowerCase()
  .refine((value) => ["", "true", "false", "1", "0"].includes(value), 'must be "true" or "false"');

const envSchema = z.object({
  DATABASE_URL: z
    .string({ error: "is not set" })
    .trim()
    .regex(/^postgres(ql)?:\/\//, "must start with postgres:// or postgresql://"),
  AI_PROVIDER: z.enum(["google", "openai", "anthropic", "mock"]).optional(),
  MOCK_AI: boolish.optional(),
  EXECUTOR: z.enum(["local", "piston"]).optional(),
  PISTON_URL: z.string().trim().url("must be a URL such as http://localhost:2000/api/v2").optional(),
  EXEC_CONCURRENCY: z
    .string()
    .trim()
    .regex(/^\d+$/, "must be a whole number from 1 to 16")
    .refine((value) => Number(value) >= 1 && Number(value) <= 16, "must be from 1 to 16")
    .optional(),
  TOKEN_TECHNIQUES: z.string().optional(),
});

export type EnvIssue = { name: string; message: string };
export type EnvResult = { ok: true } | { ok: false; issues: EnvIssue[] };

function present(value: string | undefined): value is string {
  return value !== undefined && value.trim() !== "";
}

function normalized(env: Env): Env {
  // Empty values (KEY=) behave as unset, as they do everywhere else.
  return Object.fromEntries(Object.entries(env).filter(([, value]) => present(value)));
}

export function validateEnv(source: Env): EnvResult {
  const env = normalized(source);
  const issues: EnvIssue[] = [];
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      if (issues.some((existing) => existing.name === String(issue.path[0]))) continue;
      issues.push({ name: String(issue.path[0] ?? "env"), message: issue.message });
    }
  }

  if (present(env.TOKEN_TECHNIQUES)) {
    const unknown = env.TOKEN_TECHNIQUES.split(",")
      .map((name) => name.trim())
      .filter((name) => name !== "" && !(TECHNIQUE_KEYS as readonly string[]).includes(name));
    if (unknown.length > 0) {
      issues.push({
        name: "TOKEN_TECHNIQUES",
        message: `unknown technique ${unknown.join(", ")}; use ${TECHNIQUE_KEYS.join(", ")}`,
      });
    }
  }

  const mock = ["true", "1"].includes((env.MOCK_AI ?? "").toLowerCase());
  const provider = env.AI_PROVIDER ?? "openai";
  if (!mock) {
    if (provider === "openai" && !present(env.OPENAI_API_KEY)) {
      issues.push({ name: "OPENAI_API_KEY", message: "is required when AI_PROVIDER=openai and MOCK_AI is not true" });
    }
    if (provider === "anthropic" && !present(env.ANTHROPIC_API_KEY)) {
      issues.push({ name: "ANTHROPIC_API_KEY", message: "is required when AI_PROVIDER=anthropic and MOCK_AI is not true" });
    }
    if (provider === "google" && !present(env.GOOGLE_GENERATIVE_AI_API_KEY) && !present(env.GEMINI_API_KEY)) {
      issues.push({
        name: "GOOGLE_GENERATIVE_AI_API_KEY",
        message: "is required when AI_PROVIDER=google and MOCK_AI is not true (GEMINI_API_KEY also works)",
      });
    }
  }
  return issues.length === 0 ? { ok: true } : { ok: false, issues };
}

/** The block printed at boot. Names and reasons only, never values. */
export function formatEnvFailure(issues: readonly EnvIssue[]): string {
  const width = Math.max(...issues.map((issue) => issue.name.length));
  const lines = issues.map((issue) => `  ${issue.name.padEnd(width)}  ${issue.message}`);
  return [
    "",
    `Verdict cannot start: ${issues.length} environment variable${issues.length === 1 ? "" : "s"} invalid.`,
    ...lines,
    "",
    "Fix .env (see .env.example), or set MOCK_AI=true to run the whole app offline.",
    "",
  ].join("\n");
}

/** Prints the block and exits with code 1 when the environment is invalid. */
export function assertEnvOnBoot(env: Env = process.env): void {
  const result = validateEnv(env);
  if (result.ok) return;
  console.error(formatEnvFailure(result.issues));
  process.exit(1);
}
