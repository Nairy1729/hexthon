import type { Persona } from "@/lib/persona";
import type { Audience } from "./view";

/**
 * Who the scorecard is built for. A candidate persona, or an explicit
 * `?audience=candidate` (which the candidate page always sends), always gets
 * the redacted copy. Evaluator detail needs the evaluator or admin persona.
 */
export function resolveAudience(
  persona: Persona,
  requested: Audience | undefined,
): Audience {
  if (persona === "candidate" || requested === "candidate") return "candidate";
  return persona === "evaluator" || persona === "admin" ? "evaluator" : "candidate";
}
