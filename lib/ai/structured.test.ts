import { APICallError, TypeValidationError } from "@ai-sdk/provider";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

type Call = { providerOptions?: unknown };
type Step = "schema_error" | "socket_error" | "ok";

// A plain function stub rather than a throwing vi.fn, which vitest 5 reports as a failure.
const stub = vi.hoisted(() => ({ calls: [] as Call[], plan: [] as Step[] }));

vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  generateObject: async (call: Call) => {
    stub.calls.push(call);
    const step = stub.plan.shift() ?? "ok";
    if (step === "schema_error") {
      const { APICallError: ApiError } = await import("@ai-sdk/provider");
      throw new ApiError({
        message: "Invalid JSON payload: unknown response_schema field",
        url: "u",
        requestBodyValues: {},
        statusCode: 400,
      });
    }
    if (step === "socket_error") throw new Error("socket hang up");
    return { object: { goal: "x" }, usage: { inputTokens: 10, outputTokens: 4 } };
  },
}));

import { generateStructured, isSchemaError } from "./structured";

const schema = z.object({ goal: z.string() });
const args = (provider: string) => ({
  model: {} as never,
  provider,
  schema,
  system: "s",
  prompt: "p",
  signal: new AbortController().signal,
});

async function rejection(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise;
  } catch (error) {
    return error as Error;
  }
  throw new Error("expected the call to reject");
}

describe("generateStructured", () => {
  beforeEach(() => {
    stub.calls.length = 0;
    stub.plan.length = 0;
  });

  it("retries Google once with structuredOutputs off after a schema error", async () => {
    stub.plan.push("schema_error", "ok");
    const result = await generateStructured(args("google"));
    expect(result).toEqual({ object: { goal: "x" }, inputTokens: 10, outputTokens: 4 });
    expect(stub.calls).toHaveLength(2);
    expect(stub.calls[0]?.providerOptions).toBeUndefined();
    expect(stub.calls[1]?.providerOptions).toEqual({ google: { structuredOutputs: false } });
  });

  it("throws after a second failure so the caller falls back", async () => {
    stub.plan.push("schema_error", "schema_error");
    const error = await rejection(generateStructured(args("google")));
    expect(APICallError.isInstance(error)).toBe(true);
    expect(stub.calls).toHaveLength(2);
  });

  it("does not retry other providers", async () => {
    stub.plan.push("schema_error");
    await rejection(generateStructured(args("openai")));
    expect(stub.calls).toHaveLength(1);
  });

  it("does not retry a non-schema error", async () => {
    stub.plan.push("socket_error");
    const error = await rejection(generateStructured(args("google")));
    expect(error.message).toBe("socket hang up");
    expect(stub.calls).toHaveLength(1);
  });
});

describe("isSchemaError", () => {
  it("recognizes validation errors and 400 schema errors only", () => {
    const schemaFailure = new APICallError({
      message: "unknown response_schema field",
      url: "u",
      requestBodyValues: {},
      statusCode: 400,
    });
    const serverFailure = new APICallError({
      message: "internal error",
      url: "u",
      requestBodyValues: {},
      statusCode: 500,
    });
    expect(isSchemaError(schemaFailure)).toBe(true);
    expect(isSchemaError(serverFailure)).toBe(false);
    expect(isSchemaError(new TypeValidationError({ value: 1, cause: new Error("bad") }))).toBe(true);
    expect(isSchemaError(new Error("timeout"))).toBe(false);
  });
});
