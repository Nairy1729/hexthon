import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { NavLinks } from "@/components/shell/NavLinks";
import { HealthPill } from "@/components/shell/HealthPill";
import { PersonaSwitcher } from "@/components/shell/PersonaSwitcher";
import { ThemeToggle } from "@/components/shell/ThemeToggle";
import { SoundToggle } from "@/components/shell/SoundToggle";
import { getPersona, type Persona } from "@/lib/persona";

const LINKS: Record<Persona, Array<{ href: string; label: string }>> = {
  admin: [{ href: "/admin/challenges", label: "Challenges" }],
  candidate: [{ href: "/candidate", label: "Challenges" }],
  evaluator: [{ href: "/evaluator", label: "Candidates" }],
};

export async function TopNav() {
  const persona = await getPersona();

  return (
    <header className="sticky top-0 z-40 grid h-14 grid-cols-[1fr_auto_1fr] items-center border-b border-border/80 bg-background/95 px-6 shadow-2xs backdrop-blur-md print:hidden">
      <Link href="/" className="w-fit" aria-label="Verdict home">
        <Logo />
      </Link>
      <NavLinks links={LINKS[persona]} />
      <div className="flex items-center justify-end gap-2">
        <HealthPill />
        <SoundToggle />
        <ThemeToggle />
        <PersonaSwitcher persona={persona} />
      </div>
    </header>
  );
}
