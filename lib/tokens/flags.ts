import { z } from "zod";
import { TECHNIQUE_KEYS, type TechniqueFlags, type TechniqueKey } from "./types";

export const ALL_TECHNIQUES_ON: TechniqueFlags = {
  stable_prefix: true,
  code_elision: true,
  rolling_summary: true,
  diff_context: true,
};

export const ALL_TECHNIQUES_OFF: TechniqueFlags = {
  stable_prefix: false,
  code_elision: false,
  rolling_summary: false,
  diff_context: false,
};

export const techniqueFlagsSchema = z.object({
  stable_prefix: z.boolean(),
  code_elision: z.boolean(),
  rolling_summary: z.boolean(),
  diff_context: z.boolean(),
});

/** Parses `TOKEN_TECHNIQUES`, a comma list. Unset or blank means all four. Unknown names are ignored. */
export function parseTechniqueEnv(value: string | undefined): TechniqueFlags {
  if (value === undefined || value.trim() === "") return { ...ALL_TECHNIQUES_ON };
  const wanted = new Set(
    value
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part.length > 0),
  );
  const flags = { ...ALL_TECHNIQUES_OFF };
  for (const key of TECHNIQUE_KEYS) flags[key] = wanted.has(key);
  return flags;
}

/**
 * The flags for one request: the environment default, replaced by the request
 * override only for the admin persona. Everyone else's override is ignored.
 */
export function resolveTechniqueFlags(input: {
  envValue: string | undefined;
  override: Partial<Record<TechniqueKey, boolean>> | undefined;
  persona: string | null | undefined;
}): TechniqueFlags {
  const base = parseTechniqueEnv(input.envValue);
  if (input.persona !== "admin" || !input.override) return base;
  const merged = { ...base };
  for (const key of TECHNIQUE_KEYS) {
    const value = input.override[key];
    if (typeof value === "boolean") merged[key] = value;
  }
  return merged;
}

export function activeTechniqueCount(flags: TechniqueFlags): number {
  return TECHNIQUE_KEYS.filter((key) => flags[key]).length;
}
