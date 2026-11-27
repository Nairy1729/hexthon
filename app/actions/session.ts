"use server";

import { redirect } from "next/navigation";
import { createSession } from "@/lib/session/create";
import { injectBug as injectBugForSession } from "@/lib/session/inject";
import { recordClientEvent, saveCurrentCode } from "@/lib/session/mutations";
import { expireIfDue, submitSessionWithCode } from "@/lib/session/submit";
import {
  clientIntegrityEventSchema,
  saveCodeSchema,
  sessionIdParamSchema,
  startSessionSchema,
} from "@/lib/session/schemas";

export type StartFieldErrors = Partial<
  Record<"candidateName" | "candidateEmail" | "language", string>
>;

export type StartSessionState =
  | { ok: false; error: string; fieldErrors: StartFieldErrors }
  | undefined;

export async function startSession(input: unknown): Promise<StartSessionState> {
  const parsed = startSessionSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: StartFieldErrors = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (
        (key === "candidateName" ||
          key === "candidateEmail" ||
          key === "language") &&
        !fieldErrors[key]
      ) {
        fieldErrors[key] = issue.message;
      }
    }
    return {
      ok: false,
      error: "Fix the highlighted fields and start again.",
      fieldErrors,
    };
  }

  const result = await createSession(parsed.data);
  if (!result.ok) {
    return {
      ok: false,
      error:
        result.error === "language_not_offered"
          ? "That language is not offered for this challenge."
          : "That challenge is no longer published.",
      fieldErrors: {},
    };
  }
  redirect(`/candidate/session/${result.sessionId}`);
}

export async function saveCode(sessionId: string, code: string) {
  const parsed = saveCodeSchema.safeParse({ sessionId, code });
  if (!parsed.success) {
    return { ok: false as const, error: "invalid_request" as const };
  }
  return saveCurrentCode(parsed.data.sessionId, parsed.data.code);
}

export async function recordIntegrityEvent(input: unknown) {
  const parsed = clientIntegrityEventSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: "invalid_request" as const };
  }
  const { sessionId, type, metadata } = parsed.data;
  return recordClientEvent(sessionId, type, metadata ?? {});
}

/**
 * Saves the final code, moves the session to `submitted`, and redirects to the
 * closed-session page. Returns an error result instead of redirecting when the
 * session cannot be submitted.
 */
export async function submitSession(sessionId: string, code: string) {
  const parsed = saveCodeSchema.safeParse({ sessionId, code });
  if (!parsed.success) {
    return { ok: false as const, error: "invalid_request" as const };
  }
  const result = await submitSessionWithCode(parsed.data.sessionId, parsed.data.code);
  if (!result.ok) return result;
  redirect(`/candidate/session/${parsed.data.sessionId}/submitted`);
}

/** Called when the countdown reaches 0. Idempotent; the server clock decides. */
export async function expireSession(sessionId: string) {
  const parsed = sessionIdParamSchema.safeParse(sessionId);
  if (!parsed.success) {
    return { ok: false as const, error: "invalid_request" as const };
  }
  return expireIfDue(parsed.data);
}

/**
 * Injects a defect into the candidate's passing code and starts the debugging
 * flow. The result carries the mutated code and failing counts, never the diff
 * or which defect it is.
 */
export async function injectBug(sessionId: string) {
  const parsed = sessionIdParamSchema.safeParse(sessionId);
  if (!parsed.success) {
    return { ok: false as const, error: "invalid_request" as const };
  }
  return injectBugForSession(parsed.data);
}
