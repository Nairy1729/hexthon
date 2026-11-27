import { redirect } from "next/navigation";
import { allowedPersona, ADMIN_ONLY } from "@/lib/auth/guard";
import { getPersona, personaHome } from "@/lib/persona";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!(await allowedPersona(ADMIN_ONLY))) redirect(personaHome(await getPersona()));
  return children;
}
