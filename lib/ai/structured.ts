import { generateObject, NoObjectGeneratedError, type LanguageModel } from "ai";
import { APICallError, TypeValidationError } from "@ai-sdk/provider";
import type { z } from "zod";

/** The provider or the SDK refused or could not satisfy the schema, as opposed to a network or abort error. */
export function isSchemaError(error: unknown): boolean {
  if (NoObjectGeneratedError.isInstance(error)) return true;
  if (TypeValidationError.isInstance(error)) return true;
  if (APICallError.isInstance(error)) {
    return error.statusCode === 400 && /schema|response_?schema|structured|json/i.test(error.message);
  }
  return false;
}

export type StructuredResult<T> = { object: T; inputTokens: number; outputTokens: number };

/**
 * One structured-output call with a flat Zod schema. On a schema error from
 * Google it retries once with `structuredOutputs: false` (Gemini's schema
 * support is narrower than JSON Schema, so the model is asked for plain JSON
 * and the SDK validates it). Any other error, or a second failure, is thrown
 * for the caller to turn into its heuristic or extractive fallback. The abort
 * signal is shared, so the caller's timeout covers both attempts.
 */
export async function generateStructured<S extends z.ZodType>(args: {
  model: LanguageModel;
  provider?: string;
  schema: S;
  system: string;
  prompt: string;
  signal: AbortSignal;
  maxOutputTokens?: number;
}): Promise<StructuredResult<z.infer<S>>> {
  const call = async (providerOptions?: { google: { structuredOutputs: boolean } }) => {
    const result = await generateObject({
      model: args.model,
      schema: args.schema,
      system: args.system,
      prompt: args.prompt,
      temperature: 0,
      maxOutputTokens: args.maxOutputTokens,
      abortSignal: args.signal,
      providerOptions,
    });
    return {
      object: result.object as z.infer<S>,
      inputTokens: result.usage.inputTokens ?? 0,
      outputTokens: result.usage.outputTokens ?? 0,
    };
  };
  try {
    return await call();
  } catch (error) {
    if (args.provider === "google" && isSchemaError(error) && !args.signal.aborted) {
      return call({ google: { structuredOutputs: false } });
    }
    throw error;
  }
}
