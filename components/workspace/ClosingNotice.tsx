"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const SLOW_AFTER_MS = 8000;

/**
 * Shown for the moment between the server closing the session and the page
 * re-rendering as the closed view. If that takes over 8 seconds, offer a reload.
 */
export function ClosingNotice({ title }: { title: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => window.clearTimeout(id);
  }, []);

  return (
    <div className="mx-auto w-full max-w-xl px-4 py-8">
      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">{title}</CardTitle>
          <CardDescription>
            {slow
              ? "The summary is taking longer than expected. Reload to see it."
              : "Loading the summary of your session."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {slow ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => window.location.reload()}
            >
              Reload page
            </Button>
          ) : (
            <Loader2
              className="size-4 animate-spin text-muted-foreground"
              aria-label="Loading"
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
