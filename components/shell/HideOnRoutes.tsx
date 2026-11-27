"use client";

import { usePathname } from "next/navigation";

/** Hides its children on routes that bring their own chrome: the landing page and share links. */
export function HideOnRoutes({ exact = [], prefixes = [], children }: { exact?: string[]; prefixes?: string[]; children: React.ReactNode }) {
  const pathname = usePathname();
  if (exact.includes(pathname) || prefixes.some((prefix) => pathname.startsWith(prefix))) return null;
  return <>{children}</>;
}
