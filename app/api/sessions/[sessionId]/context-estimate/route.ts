import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { resolveProviderName } from "@/lib/ai/providers";
import { getPersona } from "@/lib/persona";
import { getGenerationContext } from "@/lib/session/queries";
import { sessionIdParamSchema } from "@/lib/session/schemas";
import { buildContext } from "@/lib/tokens/context/build";
import { loadContextInputs } from "@/lib/tokens/context/load";
import { resolveTechniqueFlags } from "@/lib/tokens/flags";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const querySchema = z.object({
  promptTokens: z.coerce.number().int().min(0).max(100_000).default(0),
});

/** A placeholder with the requested token count. Only its size matters. */
function placeholderPrompt(tokens: number): string {
  return tokens > 0 ? Array.from({ length: tokens }, () => "token").join(" ") : "";
}

/**
 * Dry run of the request builder for the composer's estimate line: no
 * persistence, no summarizer call. It uses the stored summary, or an
 * extractive one built inline. Returns sizes only, never message text.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const parsedId = sessionIdParamSchema.safeParse((await params).sessionId);
  if (!parsedId.success) return NextResponse.json({ error: "session_not_found" }, { status: 404 });
  const query = querySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!query.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });

  const context = await getGenerationContext(parsedId.data);
  if (!context) return NextResponse.json({ error: "session_not_found" }, { status: 404 });
  const { session, challenge } = context;
  const persona = await getPersona();
  const flags = resolveTechniqueFlags({
    envValue: process.env.TOKEN_TECHNIQUES,
    override: undefined,
    persona,
  });
  let provider: ReturnType<typeof resolveProviderName>;
  try {
    provider = resolveProviderName();
  } catch {
    provider = "mock";
  }
  const inputs = await loadContextInputs(parsedId.data);
  const built = buildContext({
    session: {
      phase: session.phase,
      language: session.language,
      lastCodeSent: inputs.lastCodeSent,
      contextSummary: inputs.contextSummary,
    },
    challenge,
    turns: inputs.turns,
    currentCode: session.currentCode,
    lastRun: inputs.lastRun,
    prompt: placeholderPrompt(query.data.promptTokens),
    flags,
    provider,
  });
  return NextResponse.json({
    estimate: {
      request: built.promptTokensEstimated,
      raw: built.rawTokensEstimated,
      techniques: built.techniques,
    },
  });
}
