"use client";

import { AlertTriangle, ArrowLeft, Eye, EyeOff, Info, Loader2, Save, Upload } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { getAdminChallengeAction, setPublishedAction } from "@/app/actions/admin";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { SaveSuccess } from "@/lib/admin/mutations";
import type { AdminChallengeDetail } from "@/lib/admin/queries";
import type { ChecklistItem, ChecklistResult, EditorTab } from "@/lib/admin/publishChecklist";
import { ChecklistPopover } from "./ChecklistPopover";
import { EDITOR_TABS, isEditorTab, type EditorShared, type SaveHandler } from "./editor-types";
import { panelIds, tabScope, triggerIds } from "./tab-ids";

// Every tab stays mounted (Ctrl+S saves them all), but each loads as its own chunk: zod and
// react-hook-form alone are about 130 kB, so the editor shell paints first.
const tabLoading = () => <Skeleton className="h-64 w-full" />;
const DetailsTab = dynamic(() => import("./DetailsTab").then((module) => module.DetailsTab), { loading: tabLoading });
const TestsTab = dynamic(() => import("./TestsTab").then((module) => module.TestsTab), { loading: tabLoading });
const ReferenceTab = dynamic(() => import("./ReferenceTab").then((module) => module.ReferenceTab), { loading: tabLoading });
const BugCatalogTab = dynamic(() => import("./BugCatalogTab").then((module) => module.BugCatalogTab), { loading: tabLoading });
const RubricTab = dynamic(() => import("./RubricTab").then((module) => module.RubricTab), { loading: tabLoading });

/** Tabs that remount after a save, to pick up server-assigned ids. */
const REMOUNT_ON_SAVE: Record<EditorTab, EditorTab[]> = {
  details: [],
  tests: ["tests", "bugs"],
  reference: [],
  bugs: ["bugs"],
  rubric: [],
};

const EMPTY_DIRTY: Record<EditorTab, boolean> = {
  details: false,
  tests: false,
  reference: false,
  bugs: false,
  rubric: false,
};

export function ChallengeEditor({
  initial,
  initialTab,
}: {
  initial: AdminChallengeDetail | null;
  initialTab: EditorTab;
}) {
  const router = useRouter();
  const [challenge, setChallenge] = useState<AdminChallengeDetail | null>(initial);
  const [checklist, setChecklist] = useState<ChecklistResult | null>(initial?.checklist ?? null);
  const [tab, setTab] = useState<EditorTab>(initial ? initialTab : "details");
  const [dirty, setDirty] = useState(EMPTY_DIRTY);
  const [versions, setVersions] = useState<Record<EditorTab, number>>({ details: 0, tests: 0, reference: 0, bugs: 0, rubric: 0 });
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [confirmUnpublish, setConfirmUnpublish] = useState(false);
  const [refusal, setRefusal] = useState<ChecklistItem[] | null>(null);
  const [verifyResults, setVerifyResults] = useState<EditorShared["verifyResults"]>({});
  const [previews, setPreviews] = useState<EditorShared["previews"]>({});
  const [busy, setBusy] = useState<string | null>(null);
  const savers = useRef<Record<EditorTab, SaveHandler | null>>({ details: null, tests: null, reference: null, bugs: null, rubric: null });
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  const challengeId = challenge?.id ?? null;
  const scope = tabScope("editor", challenge?.slug);
  const anyDirty = Object.values(dirty).some(Boolean);
  const dirtyCount = Object.values(dirty).filter(Boolean).length;

  const tabCallbacks = useMemo(() => {
    const entries = EDITOR_TABS.map(({ id }) => [
      id,
      {
        onDirtyChange: (value: boolean) => setDirty((current) => (current[id] === value ? current : { ...current, [id]: value })),
        registerSave: (handler: SaveHandler | null) => {
          savers.current[id] = handler;
        },
      },
    ]);
    return Object.fromEntries(entries) as Record<EditorTab, { onDirtyChange: (value: boolean) => void; registerSave: (handler: SaveHandler | null) => void }>;
  }, []);

  const refresh = useCallback(async (): Promise<AdminChallengeDetail | null> => {
    if (!challengeId) return null;
    try {
      const result = await getAdminChallengeAction(challengeId);
      if (result.ok) {
        setChallenge(result.challenge);
        setChecklist(result.challenge.checklist);
        return result.challenge;
      }
    } catch {
      toast.error("Could not refresh the checklist. Reload the page if it looks stale.");
    }
    return null;
  }, [challengeId]);

  const selectTab = useCallback(
    (next: EditorTab) => {
      setTab(next);
      if (challengeId) router.replace(`/admin/challenges/${challengeId}/edit?tab=${next}`, { scroll: false });
    },
    [challengeId, router],
  );

  const handleSaved = useCallback(
    (source: EditorTab) => async (result: SaveSuccess) => {
      setChecklist(result.checklist);
      setRefusal(null);
      // Saved tests, references, and templates make earlier runs obsolete.
      if (source !== "details" && source !== "rubric") setPreviews({});
      if (source === "tests") setVerifyResults({});
      if (!challengeId) {
        toast.success("Draft created. Add tests, references, and templates next.");
        router.replace(`/admin/challenges/${result.id}/edit?tab=tests`);
        return;
      }
      // Re-read first: the tab remounts from the fresh data (ids, resets from the server).
      await refresh();
      setVersions((current) => {
        const next = { ...current };
        for (const target of REMOUNT_ON_SAVE[source]) {
          if (target === source || !dirtyRef.current[target]) next[target] += 1;
        }
        return next;
      });
      toast.success(`Saved ${EDITOR_TABS.find((entry) => entry.id === source)?.label.toLowerCase()}`);
    },
    [challengeId, refresh, router],
  );

  const saveActive = useCallback(async () => {
    const handler = savers.current[tab];
    if (!handler || saving) return;
    setSaving(true);
    try {
      await handler();
    } finally {
      setSaving(false);
    }
  }, [tab, saving]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveActive();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [saveActive]);

  useEffect(() => {
    if (!anyDirty) return;
    function onBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [anyDirty]);

  async function setPublished(next: boolean) {
    if (!challengeId) return;
    if (next && anyDirty) {
      toast.error(`Save ${dirtyCount} ${dirtyCount === 1 ? "tab" : "tabs"} with unsaved changes before publishing.`);
      return;
    }
    setPublishing(true);
    setRefusal(null);
    try {
      const result = await setPublishedAction(challengeId, next);
      if (result.ok) {
        setChecklist(result.checklist);
        await refresh();
        toast.success(next ? "Published. Candidates can start this challenge." : "Unpublished. Candidates no longer see it.");
      } else if (result.error === "checklist_failed") {
        setChecklist(result.checklist);
        setRefusal(result.checklist.failing);
        await refresh();
        toast.error(`Not published: ${result.checklist.failing.length} ${result.checklist.failing.length === 1 ? "check fails" : "checks fail"}.`);
      } else {
        toast.error(result.error === "forbidden" ? "Only the admin persona can publish." : "This challenge no longer exists.");
      }
    } catch {
      toast.error(`Could not ${next ? "publish" : "unpublish"}. Check the connection and try again.`);
    } finally {
      setPublishing(false);
    }
  }

  const isPublished = challenge?.isPublished ?? false;
  const sessionCount = challenge?.sessionCount ?? 0;
  const shared: EditorShared = {
    verifyResults,
    setVerifyResult: (language, result) => setVerifyResults((current) => ({ ...current, [language]: result })),
    previews,
    setPreview: (templateId, result) => setPreviews((current) => ({ ...current, [templateId]: result })),
    busy,
    setBusy,
  };
  const tabProps = (id: EditorTab) => ({
    shared,
    challengeId,
    challenge,
    onSaved: (result: SaveSuccess) => void handleSaved(id)(result),
    onRefresh: () => void refresh(),
    ...tabCallbacks[id],
  });

  return (
    <div className="flex flex-col">
      <div className="sticky top-0 z-20 flex flex-wrap items-center gap-2 border-b border-border bg-background px-4 py-2">
        <Button asChild size="icon-sm" variant="ghost" aria-label="Back to challenges">
          <Link href="/admin/challenges">
            <ArrowLeft />
          </Link>
        </Button>
        <h1 className="min-w-0 truncate text-base font-semibold tracking-tight">{challenge?.title ?? "New challenge"}</h1>
        <Badge variant={isPublished ? "default" : "secondary"} className={isPublished ? "bg-pass text-pass-foreground" : undefined}>
          {isPublished ? "Published" : "Draft"}
        </Badge>
        {anyDirty ? (
          <span className="flex items-center gap-1 text-xs text-warn-ink" role="status">
            <span className="size-1.5 rounded-full bg-warn" aria-hidden="true" />
            Unsaved changes in {dirtyCount} {dirtyCount === 1 ? "tab" : "tabs"}
          </span>
        ) : null}
        <div className="ml-auto flex items-center gap-2">
          <ChecklistPopover checklist={checklist} challengeId={challengeId} onNavigate={selectTab} />
          <Button type="button" size="sm" variant="outline" disabled={saving || (challengeId !== null && !dirty[tab])} onClick={() => void saveActive()}>
            {saving ? <Loader2 className="animate-spin" /> : <Save />}
            {saving ? "Saving" : "Save"}
            <kbd className="ml-1 font-mono text-xs text-muted-foreground">Ctrl S</kbd>
          </Button>
          {isPublished ? (
            <Button type="button" size="sm" variant="outline" disabled={publishing} onClick={() => setConfirmUnpublish(true)}>
              {publishing ? <Loader2 className="animate-spin" /> : <EyeOff />}
              Unpublish
            </Button>
          ) : (
            <Button type="button" size="sm" disabled={publishing || !challengeId} onClick={() => void setPublished(true)}>
              {publishing ? <Loader2 className="animate-spin" /> : <Upload />}
              {publishing ? "Checking" : "Publish"}
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-3 px-4 pt-3">
        {sessionCount > 0 ? (
          <Alert>
            <Info />
            <AlertTitle>
              {sessionCount} {sessionCount === 1 ? "session uses" : "sessions use"} this challenge
            </AlertTitle>
            <AlertDescription>
              Test and rubric changes apply to future sessions only; existing scorecards keep their evidence.
            </AlertDescription>
          </Alert>
        ) : null}
        {refusal ? (
          <Alert variant="destructive">
            <AlertTriangle />
            <AlertTitle>
              Not published: {refusal.length} {refusal.length === 1 ? "check fails" : "checks fail"}
            </AlertTitle>
            <AlertDescription>
              <ul className="mt-1 flex flex-col gap-1">
                {refusal.map((item) => (
                  <li key={item.key} className="flex flex-wrap items-baseline gap-x-2">
                    <span>{item.detail}</span>
                    <button
                      type="button"
                      className="text-xs underline underline-offset-2"
                      onClick={() => selectTab(item.tab)}
                    >
                      Fix in {EDITOR_TABS.find((entry) => entry.id === item.tab)?.label}
                    </button>
                  </li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        ) : null}
      </div>

      <Tabs
        orientation="vertical"
        value={tab}
        onValueChange={(value) => isEditorTab(value) && selectTab(value)}
        className="flex-col gap-4 px-4 py-3 md:flex-row"
      >
        <TabsList variant="line" className="w-full shrink-0 md:w-44">
          {EDITOR_TABS.map((entry) => (
            <TabsTrigger
              key={entry.id}
              value={entry.id}
              disabled={!challengeId && entry.id !== "details"}
              {...triggerIds(scope, entry.id)}
            >
              {entry.label}
              {dirty[entry.id] ? <span className="ml-auto size-1.5 rounded-full bg-warn" aria-label="Unsaved" /> : null}
            </TabsTrigger>
          ))}
        </TabsList>
        <div className="min-w-0 flex-1">
          <TabsContent value="details" forceMount hidden={tab !== "details"} {...panelIds(scope, "details")}>
            <DetailsTab key={`details-${versions.details}`} {...tabProps("details")} />
          </TabsContent>
          {challengeId ? (
            <>
              <TabsContent value="tests" forceMount hidden={tab !== "tests"} {...panelIds(scope, "tests")}>
                <TestsTab key={`tests-${versions.tests}`} {...tabProps("tests")} />
              </TabsContent>
              <TabsContent value="reference" forceMount hidden={tab !== "reference"} {...panelIds(scope, "reference")}>
                <ReferenceTab key={`reference-${versions.reference}`} {...tabProps("reference")} />
              </TabsContent>
              <TabsContent value="bugs" forceMount hidden={tab !== "bugs"} {...panelIds(scope, "bugs")}>
                <BugCatalogTab key={`bugs-${versions.bugs}`} {...tabProps("bugs")} />
              </TabsContent>
              <TabsContent value="rubric" forceMount hidden={tab !== "rubric"} {...panelIds(scope, "rubric")}>
                <RubricTab key={`rubric-${versions.rubric}`} {...tabProps("rubric")} />
              </TabsContent>
            </>
          ) : (
            <p className={tab === "details" ? "mt-3 text-xs text-muted-foreground" : "hidden"}>
              Save the details to create a draft. Tests, reference solutions, bug templates, and rubric unlock after the first save.
            </p>
          )}
        </div>
      </Tabs>

      <AlertDialog open={confirmUnpublish} onOpenChange={setConfirmUnpublish}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Unpublish {challenge?.title}?</AlertDialogTitle>
            <AlertDialogDescription>
              Candidates will no longer see this challenge on /candidate. {sessionCount} existing {sessionCount === 1 ? "session keeps" : "sessions keep"} running and keep their scorecards.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep published</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmUnpublish(false);
                void setPublished(false);
              }}
            >
              <Eye />
              Unpublish
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
