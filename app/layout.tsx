import type { Metadata } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { QueryProvider } from "@/components/providers/query-provider";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { CommandPalette } from "@/components/palette/CommandPalette";
import { HideOnRoutes } from "@/components/shell/HideOnRoutes";
import { TopNav } from "@/components/shell/TopNav";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { getPersona } from "@/lib/persona";
import "./globals.css";

export const metadata: Metadata = {
  title: "Verdict",
  icons: { icon: "/favicon.svg" },
  description:
    "Measure how well developers build software with an AI assistant, and how efficiently they use tokens.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const persona = await getPersona();
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${GeistSans.variable} ${GeistMono.variable}`}
    >
      <body className="min-h-screen bg-background font-sans text-sm text-foreground antialiased">
        <ThemeProvider>
          <QueryProvider>
            <TooltipProvider>
              <HideOnRoutes exact={["/"]} prefixes={["/s/"]}>
                <TopNav />
              </HideOnRoutes>
              {children}
              <CommandPalette persona={persona} />
              <Toaster />
            </TooltipProvider>
          </QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
