"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/**
 * Shown when a route throws while rendering. The digest is the id the server
 * logged for this error, so an operator can find the stack trace.
 */
export function RouteError({
  error,
  reset,
  where,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  where: string;
}) {
  useEffect(() => {
    console.error(`${where} failed to render`, error);
  }, [error, where]);

  return (
    <main className="px-4 py-4">
      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>{where} did not load</CardTitle>
          <CardDescription>
            The server threw while building this page. Retry once; if it fails again the database may be down, so check the pill in the top bar.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {error.digest ? (
            <p className="font-mono text-xs text-muted-foreground">digest {error.digest}</p>
          ) : null}
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={reset}>
              Retry
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href="/">Back to landing</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
