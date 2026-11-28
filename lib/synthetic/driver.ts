import { eq } from "drizzle-orm";
import { extractCode } from "@/lib/ai/extract";
import { redactClarifyFences } from "@/lib/ai/gate";
import { startGeneration } from "@/lib/ai/generate";
import { db } from "@/lib/db";
import { bugTemplates, sessions } from "@/lib/db/schema";
import { executeRun, type ExecuteRunSuccess } from "@/lib/execution/execute";
import { assertSessionActive, type Phase } from "@/lib/session/engine";
import { injectBug, type InjectSuccess } from "@/lib/session/inject";
import {
  expireIfDue,
  submitSessionWithCode,
} from "@/lib/session/submit";
import {
  recordBudgetWarning,
  recordClientEvent,
  saveCurrentCode,
} from "@/lib/session/mutations";
import type { GenerateBody } from "@/lib/session/schemas";

export type Language = "python" | "javascript";
export type Hint = NonNullable<GenerateBody["hints"]>[number];

export type PromptOutcome = {
  reply: string;
  /** The code block in the reply, or null when the reply carried none. */
  code: string | null;
};

export type DebugFacts = {
  /** Public tests that failed in the latest run, by name. */
  failingPublic: string[];
  /** The words naming the injected defect's area. */
  keywords: string[];
};

/**
 * One synthetic candidate at the keyboard. Every method calls the module a
 * real request reaches (`startGeneration`, `executeRun`, `injectBug`,
 * `submitSessionWithCode`, the session mutations), and nothing here writes a
 * turn, a run, a ledger row or a phase.
 */
export class Driver {
  /** The editor contents: the last code block the assistant sent, or the injected code. */
  code = "";
  lastRun: ExecuteRunSuccess["run"] | null = null;
  baseline: InjectSuccess | null = null;

  constructor(
    readonly sessionId: string,
    readonly language: Language,
    /** The entry function name for the session's language. */
    readonly entryName: string,
  ) {}

  async phase(): Promise<Phase> {
    const [row] = await db
      .select({ phase: sessions.phase })
      .from(sessions)
      .where(eq(sessions.id, this.sessionId))
      .limit(1);
    if (!row) throw new Error(`Session ${this.sessionId} is gone.`);
    return row.phase;
  }

  /** Sends one prompt, waits for the reply and the ledger row, and applies the code it carries. */
  async prompt(text: string, options: { hints?: Hint[] } = {}): Promise<PromptOutcome> {
    const session = await assertSessionActive(this.sessionId);
    const started = await startGeneration({
      sessionId: this.sessionId,
      session,
      body: { prompt: text, code: this.code, hints: options.hints },
      persona: "candidate",
    });
    if (!started.ok) {
      throw new Error(`Prompt refused (${started.status} ${started.error}).`);
    }
    await started.result.consumeStream();
    await started.persisted;
    const raw = await started.result.text;
    const reply = started.assistantMode === "clarify" ? redactClarifyFences(raw).text : raw;
    const code = extractCode(reply, this.language);
    if (code) {
      this.code = code;
      const saved = await saveCurrentCode(this.sessionId, code);
      if (!saved.ok) throw new Error(`Autosave refused (${saved.error}).`);
    }
    return { reply, code };
  }

  /** The candidate types or pastes code of their own. It autosaves like any editor change. */
  async editCode(code: string): Promise<void> {
    this.code = code;
    const saved = await saveCurrentCode(this.sessionId, code);
    if (!saved.ok) throw new Error(`Autosave refused (${saved.error}).`);
  }

  /** The failing tests of the latest run as the candidate sees them: names, or "Hidden test N". */
  failedLabels(): string[] {
    return (this.lastRun?.results ?? [])
      .filter((result) => !result.passed)
      .map((result) => ("name" in result ? result.name : result.label));
  }

  /** Runs the editor code against every test through the run queue and the local executor. */
  async run(): Promise<ExecuteRunSuccess> {
    const session = await assertSessionActive(this.sessionId);
    const outcome = await executeRun({
      sessionId: this.sessionId,
      session,
      code: this.code,
    });
    if (!outcome.ok) throw new Error(`Run refused (${outcome.status} ${outcome.error}).`);
    this.lastRun = outcome.run;
    return outcome;
  }

  /** Injects the defect (only from tests_passing). The mutated code becomes the editor code. */
  async inject(): Promise<InjectSuccess> {
    const outcome = await injectBug(this.sessionId);
    if (!outcome.ok) throw new Error(`Injection refused (${outcome.error}).`);
    this.baseline = outcome;
    this.lastRun = outcome.baselineRun;
    this.code = outcome.code;
    return outcome;
  }

  /**
   * What the candidate learned from the failing run, for composing a debug
   * prompt: the failing public tests, and the area of the defect (read from
   * the catalog, standing for a candidate who located it in the diff).
   */
  async debugFacts(): Promise<DebugFacts> {
    const failingPublic = (this.lastRun?.results ?? [])
      .filter((result) => result.visibility === "public" && !result.passed && "name" in result)
      .map((result) => ("name" in result ? result.name : ""))
      .filter((name) => name !== "");
    const [session] = await db
      .select({ templateId: sessions.injectedBugTemplateId })
      .from(sessions)
      .where(eq(sessions.id, this.sessionId))
      .limit(1);
    let keywords: string[] = [];
    if (session?.templateId) {
      const [template] = await db
        .select({ keywords: bugTemplates.localizationKeywords })
        .from(bugTemplates)
        .where(eq(bugTemplates.id, session.templateId))
        .limit(1);
      keywords = (template?.keywords ?? []).filter((word) => /^[A-Za-z0-9_]+$/.test(word));
    }
    return { failingPublic, keywords };
  }

  async paste(chars: number): Promise<void> {
    await this.event("paste", { chars });
  }

  async blur(): Promise<void> {
    await this.event("tab_blur", {});
  }

  async focus(): Promise<void> {
    await this.event("tab_focus", {});
  }

  /** One tab switch: away, then back. */
  async tabAway(): Promise<void> {
    await this.blur();
    await this.focus();
  }

  private async event(type: "paste" | "tab_blur" | "tab_focus", metadata: { chars?: number }) {
    const result = await recordClientEvent(this.sessionId, type, metadata);
    if (!result.ok) throw new Error(`Event ${type} refused (${result.error}).`);
  }

  /** Records every budget threshold (50, 75, 90) that usage has really reached. Returns the new ones. */
  async checkBudget(): Promise<number[]> {
    const recorded: number[] = [];
    for (const threshold of [50, 75, 90]) {
      const result = await recordBudgetWarning(this.sessionId, threshold);
      if (result.ok && result.recorded) recorded.push(threshold);
    }
    return recorded;
  }

  async submit(): Promise<void> {
    const result = await submitSessionWithCode(this.sessionId, this.code);
    if (!result.ok) throw new Error(`Submit refused (${result.error}).`);
  }

  /**
   * The deadline passes. The deadline is set one second into the past and the
   * engine decides: `expireIfDue` calls `assertSessionActive`, which performs
   * the `expire` transition itself.
   */
  async letDeadlinePass(): Promise<void> {
    await db
      .update(sessions)
      .set({ deadlineAt: new Date(Date.now() - 1000) })
      .where(eq(sessions.id, this.sessionId));
    const result = await expireIfDue(this.sessionId);
    if (!result.ok || !result.expired) {
      throw new Error("The session did not expire after its deadline passed.");
    }
  }
}
