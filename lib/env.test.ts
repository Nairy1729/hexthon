import { describe, expect, it } from "vitest";
import { formatEnvFailure, validateEnv } from "./env";

const base = { DATABASE_URL: "postgresql://u:p@localhost:5432/verdict", MOCK_AI: "true" };

function issueNames(env: Record<string, string | undefined>): string[] {
  const result = validateEnv(env);
  return result.ok ? [] : result.issues.map((issue) => issue.name);
}

describe("validateEnv", () => {
  it("accepts an offline demo configuration", () => {
    expect(validateEnv(base)).toEqual({ ok: true });
  });

  it("requires DATABASE_URL", () => {
    expect(issueNames({ MOCK_AI: "true" })).toEqual(["DATABASE_URL"]);
    expect(issueNames({ DATABASE_URL: "mysql://x" , MOCK_AI: "true" })).toEqual(["DATABASE_URL"]);
  });

  it("requires the key of the chosen live provider unless MOCK_AI is true", () => {
    expect(issueNames({ ...base, MOCK_AI: "false", AI_PROVIDER: "google" })).toEqual(["GOOGLE_GENERATIVE_AI_API_KEY"]);
    expect(validateEnv({ ...base, MOCK_AI: "false", AI_PROVIDER: "google", GEMINI_API_KEY: "k" })).toEqual({ ok: true });
    expect(issueNames({ ...base, MOCK_AI: "false", AI_PROVIDER: "openai" })).toEqual(["OPENAI_API_KEY"]);
    expect(issueNames({ ...base, MOCK_AI: "false", AI_PROVIDER: "anthropic" })).toEqual(["ANTHROPIC_API_KEY"]);
    expect(validateEnv({ ...base, AI_PROVIDER: "google" })).toEqual({ ok: true });
  });

  it("fails when the selected provider has no key even if another provider's key is set", () => {
    const env = { DATABASE_URL: base.DATABASE_URL, AI_PROVIDER: "openai", MOCK_AI: "false", GEMINI_API_KEY: "k" };
    expect(issueNames(env)).toEqual(["OPENAI_API_KEY"]);
    expect(validateEnv({ ...env, MOCK_AI: "true" })).toEqual({ ok: true });
  });

  it("rejects an unknown provider, executor or technique", () => {
    expect(issueNames({ ...base, AI_PROVIDER: "gemini" })).toEqual(["AI_PROVIDER"]);
    expect(issueNames({ ...base, EXECUTOR: "docker" })).toEqual(["EXECUTOR"]);
    expect(issueNames({ ...base, TOKEN_TECHNIQUES: "stable_prefix,magic" })).toEqual(["TOKEN_TECHNIQUES"]);
  });

  it("checks PISTON_URL and EXEC_CONCURRENCY", () => {
    expect(issueNames({ ...base, EXECUTOR: "piston", PISTON_URL: "not a url" })).toEqual(["PISTON_URL"]);
    expect(issueNames({ ...base, EXEC_CONCURRENCY: "0" })).toEqual(["EXEC_CONCURRENCY"]);
    expect(issueNames({ ...base, EXEC_CONCURRENCY: "four" })).toEqual(["EXEC_CONCURRENCY"]);
    expect(validateEnv({ ...base, EXEC_CONCURRENCY: "4" })).toEqual({ ok: true });
  });

  it("treats empty values as unset", () => {
    expect(validateEnv({ ...base, OPENAI_API_KEY: "", AI_PROVIDER: "", EXECUTOR: "" })).toEqual({ ok: true });
  });
});

describe("formatEnvFailure", () => {
  it("names each variable once and never prints a value", () => {
    const result = validateEnv({ DATABASE_URL: "secret-not-a-url", MOCK_AI: "true" });
    if (result.ok) throw new Error("expected issues");
    const block = formatEnvFailure(result.issues);
    expect(block).toContain("DATABASE_URL");
    expect(block).toContain("1 environment variable invalid");
    expect(block).not.toContain("secret-not-a-url");
  });
});
