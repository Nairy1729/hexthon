"use client";

import { AlertCircle, Loader2 } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { startSession, type StartFieldErrors } from "@/app/actions/session";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Language = "python" | "javascript";

export function StartChallengeDialog({
  challengeId,
  title,
  languages,
  timeLimitMin,
  tokenBudget,
}: {
  challengeId: string;
  title: string;
  languages: Language[];
  timeLimitMin: number;
  tokenBudget: number;
}) {
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [language, setLanguage] = useState<Language>(languages[0] ?? "python");
  const [fieldErrors, setFieldErrors] = useState<StartFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    // Loaded on first submit: keeps zod out of the first-load bundle of /candidate.
    const { startSessionSchema } = await import("@/lib/session/schemas");
    const input = {
      challengeId,
      candidateName: name,
      candidateEmail: email,
      language,
    };
    const parsed = startSessionSchema.safeParse(input);
    if (!parsed.success) {
      const next: StartFieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (
          (key === "candidateName" ||
            key === "candidateEmail" ||
            key === "language") &&
          !next[key]
        ) {
          next[key] = issue.message;
        }
      }
      setFieldErrors(next);
      setFormError(null);
      return;
    }
    setFieldErrors({});
    setFormError(null);
    startTransition(async () => {
      try {
        const result = await startSession(parsed.data);
        // A successful start redirects, so a returned value is always an error.
        if (result) {
          setFieldErrors(result.fieldErrors);
          setFormError(result.error);
        }
      } catch (error) {
        // Next.js redirects surface as thrown control-flow errors; let them pass.
        if (
          typeof error === "object" &&
          error !== null &&
          "digest" in error &&
          String((error as { digest: unknown }).digest).startsWith("NEXT_REDIRECT")
        ) {
          throw error;
        }
        setFormError("The session could not be created. Check your connection and retry.");
      }
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        setOpen(next);
        if (!next) {
          setFieldErrors({});
          setFormError(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm">Start challenge</Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Start {title}</DialogTitle>
            <DialogDescription>
              The timer starts now: {timeLimitMin} minutes and{" "}
              {tokenBudget.toLocaleString("en-US")} AI tokens.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${formId}-name`}>Name</Label>
            <Input
              id={`${formId}-name`}
              value={name}
              autoComplete="name"
              placeholder="2 to 60 characters"
              aria-invalid={fieldErrors.candidateName ? true : undefined}
              disabled={pending}
              onChange={(event) => setName(event.target.value)}
            />
            {fieldErrors.candidateName ? (
              <p className="text-xs text-destructive">{fieldErrors.candidateName}</p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${formId}-email`}>Email (optional)</Label>
            <Input
              id={`${formId}-email`}
              type="email"
              value={email}
              autoComplete="email"
              placeholder="you@example.com"
              aria-invalid={fieldErrors.candidateEmail ? true : undefined}
              disabled={pending}
              onChange={(event) => setEmail(event.target.value)}
            />
            {fieldErrors.candidateEmail ? (
              <p className="text-xs text-destructive">{fieldErrors.candidateEmail}</p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${formId}-language`}>Language</Label>
            <Select
              value={language}
              onValueChange={(value) => setLanguage(value as Language)}
              disabled={pending}
            >
              <SelectTrigger id={`${formId}-language`} className="w-full font-mono">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {languages.map((item) => (
                  <SelectItem key={item} value={item} className="font-mono">
                    {item}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {fieldErrors.language ? (
              <p className="text-xs text-destructive">{fieldErrors.language}</p>
            ) : null}
          </div>

          {formError ? (
            <Alert variant="destructive">
              <AlertCircle />
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : null}
              {pending ? "Starting" : "Start timed session"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
