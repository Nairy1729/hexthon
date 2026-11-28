"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { PERSONA_COOKIE, personaHome } from "@/lib/persona";

const personaSchema = z.enum(["admin", "candidate", "evaluator"]);

export async function setPersona(persona: string) {
  const parsed = personaSchema.parse(persona);
  const jar = await cookies();
  jar.set(PERSONA_COOKIE, parsed, {
    path: "/",
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  });
  redirect(personaHome(parsed));
}
