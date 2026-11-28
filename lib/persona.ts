import { cookies } from "next/headers";

export const PERSONAS = ["admin", "candidate", "evaluator"] as const;
export type Persona = (typeof PERSONAS)[number];
export const PERSONA_COOKIE = "verdict_persona";

export function parsePersona(value: string | undefined | null): Persona {
  if (value === "admin" || value === "candidate" || value === "evaluator") {
    return value;
  }
  return "candidate";
}

export function personaHome(persona: Persona): string {
  if (persona === "candidate") {
    return "/candidate";
  }
  if (persona === "evaluator") {
    return "/evaluator";
  }
  return "/admin";
}

export async function getPersona(): Promise<Persona> {
  const jar = await cookies();
  return parsePersona(jar.get(PERSONA_COOKIE)?.value);
}
