import { NextResponse } from "next/server";
import { getPersona, type Persona } from "@/lib/persona";

/** The personas allowed in /admin: the admin only. */
export const ADMIN_ONLY: readonly Persona[] = ["admin"];
/** The personas allowed in /evaluator: the evaluator, and the admin who supervises. */
export const EVALUATOR_OR_ADMIN: readonly Persona[] = ["evaluator", "admin"];

export type Forbidden = { ok: false; error: "forbidden" };

/**
 * The server-side persona check. There is no real auth, so the cookie is the
 * identity; what matters is that every action and API in /admin and
 * /evaluator checks it on the server and never trusts the page that called.
 * Returns the persona when allowed, or null.
 */
export async function allowedPersona(allowed: readonly Persona[]): Promise<Persona | null> {
  const persona = await getPersona();
  return allowed.includes(persona) ? persona : null;
}

/** For Server Actions: `const denied = await denyUnless(ADMIN_ONLY); if (denied) return denied;` */
export async function denyUnless(allowed: readonly Persona[]): Promise<Forbidden | null> {
  return (await allowedPersona(allowed)) ? null : { ok: false, error: "forbidden" };
}

/** For Route Handlers: a 403 response, or null when the persona may continue. */
export async function forbiddenResponse(allowed: readonly Persona[]): Promise<NextResponse | null> {
  return (await allowedPersona(allowed))
    ? null
    : NextResponse.json({ error: "forbidden" }, { status: 403 });
}
