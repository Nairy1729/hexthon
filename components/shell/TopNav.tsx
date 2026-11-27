import Link from "next/link";
import { NavLinks } from "@/components/shell/NavLinks";
import { HealthPill } from "@/components/shell/HealthPill";
import { PersonaSwitcher } from "@/components/shell/PersonaSwitcher";
import { ThemeToggle } from "@/components/shell/ThemeToggle";
import { getPersona, type Persona } from "@/lib/persona";

const LINKS: Record<Persona, Array<{ href: string; label: string }>> = {
  admin: [{ href: "/admin/challenges", label: "Challenges" }],
  candidate: [{ href: "/candidate", label: "Challenges" }],
  evaluator: [{ href: "/evaluator", label: "Candidates" }],
};

export async function TopNav() {
  const persona = await getPersona();

  return (
    <header className="grid h-12 grid-cols-[1fr_auto_1fr] items-center border-b border-border px-4 print:hidden">
      <Link href="/" className="flex w-fit items-center gap-2">
        <span className="size-4 bg-info" aria-hidden="true" />
        <span className="text-sm font-semibold tracking-tight">Verdict</span>
      </Link>
      <NavLinks links={LINKS[persona]} />
      <div className="flex items-center justify-end gap-2">
        <HealthPill />
        <ThemeToggle />
        <PersonaSwitcher persona={persona} />
      </div>
    </header>
  );
}
