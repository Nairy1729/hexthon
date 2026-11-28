import { NextResponse, type NextRequest } from "next/server";
import { startGeneration } from "@/lib/ai/generate";
import { createFenceRedactor } from "@/lib/ai/gate";
import { getPersona } from "@/lib/persona";
import { generateLimiter } from "@/lib/rate-limit";
import { generateBodySchema, sessionIdParamSchema } from "@/lib/session/schemas";
import { guardActiveSession } from "@/lib/session/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PERSIST_TIMEOUT_MS = 15_000;

function clarifyGuard(): TransformStream<Uint8Array, Uint8Array> {
  const redactor = createFenceRedactor();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  return new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      const out = redactor.push(decoder.decode(chunk, { stream: true }));
      if (out) controller.enqueue(encoder.encode(out));
    },
    flush(controller) {
      const out = redactor.push(decoder.decode()) + redactor.end();
      if (out) controller.enqueue(encoder.encode(out));
    },
  });
}

function errorResponse(
  status: number,
  error: string,
  extra: Record<string, unknown> = {},
) {
  return NextResponse.json({ error, ...extra }, { status });
}

/**
 * Streams one assistant reply. The request is built and recorded by
 * `startGeneration` in `lib/ai/generate.ts`; this handler validates the
 * request and turns the model stream into an HTTP response.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const parsedId = sessionIdParamSchema.safeParse((await params).sessionId);
  if (!parsedId.success) return errorResponse(404, "session_not_found");
  const sessionId = parsedId.data;

  const guard = await guardActiveSession(sessionId);
  if (!guard.ok) return guard.response;
  if (!generateLimiter.allow(sessionId)) {
    return errorResponse(429, "rate_limited", { retryAfterMs: 2000 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return errorResponse(400, "invalid_request", { message: "Body must be JSON." });
  }
  const body = generateBodySchema.safeParse(rawBody);
  if (!body.success) {
    return errorResponse(400, "invalid_request", {
      message: body.error.issues[0]?.message ?? "Invalid request.",
    });
  }

  const started = await startGeneration({
    sessionId,
    session: guard.session,
    body: body.data,
    persona: await getPersona(),
  });
  if (!started.ok) return errorResponse(started.status, started.error, started.extra);
  const { result, persisted, assistantMode } = started;

  // Finish generation and persistence even if the browser disconnects.
  void result.consumeStream();

  const textResponse = result.toTextStreamResponse();
  if (!textResponse.body) {
    return errorResponse(502, "provider_error", { message: "Empty response body." });
  }
  // A clarify reply never shows code, even if the model wrote some; the stored
  // turn is redacted the same way in `startGeneration`.
  const source =
    assistantMode === "clarify" ? textResponse.body.pipeThrough(clarifyGuard()) : textResponse.body;
  // Hold the stream open until the turn and ledger rows are written, so the
  // client's refetch after the stream ends always sees the new turn.
  const body$ = source.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      async flush() {
        const timeout = new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error("Timed out saving the turn.")),
            PERSIST_TIMEOUT_MS,
          ),
        );
        await Promise.race([persisted, timeout]);
      },
    }),
  );
  // Read the first chunk before committing to a 200, so a provider failure
  // before any output (bad key, network, 4xx) becomes a JSON 502 instead of a
  // dropped connection.
  const reader = body$.getReader();
  let first: ReadableStreamReadResult<Uint8Array>;
  try {
    first = await reader.read();
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "The AI provider request failed.";
    return errorResponse(502, "provider_error", { message });
  }

  const forwarded = new ReadableStream<Uint8Array>({
    start(controller) {
      if (!first.done) controller.enqueue(first.value);
      else controller.close();
    },
    async pull(controller) {
      if (first.done) return;
      try {
        const next = await reader.read();
        if (next.done) controller.close();
        else controller.enqueue(next.value);
      } catch (error) {
        controller.error(error);
      }
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });
  return new Response(forwarded, {
    status: 200,
    headers: textResponse.headers,
  });
}
