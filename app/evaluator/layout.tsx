import { redirect } from "next/navigation";
import { allowedPersona, EVALUATOR_OR_ADMIN } from "@/lib/auth/guard";
import { getPersona, personaHome } from "@/lib/persona";

export default async function EvaluatorLayout({ children }: { children: React.ReactNode }) {
  if (!(await allowedPersona(EVALUATOR_OR_ADMIN))) redirect(personaHome(await getPersona()));
  return children;
}
