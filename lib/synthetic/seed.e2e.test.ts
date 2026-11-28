import { describe, expect, it } from "vitest";

/**
 * Runs the synthetic-candidate seed against the real database, through the
 * real engine and the local executor. Skipped unless SYNTHETIC_E2E=1:
 *
 *   $env:SYNTHETIC_E2E = "1"; pnpm exec vitest run lib/synthetic/seed.e2e.test.ts
 *
 * It replaces the synthetic sessions (twice, to prove idempotence) and nothing else.
 */
describe.skipIf(process.env.SYNTHETIC_E2E !== "1")("synthetic candidates (database)", () => {
  it(
    "creates exactly five scored sessions, and again after a rerun",
    async () => {
      if (!process.env.DATABASE_URL) process.loadEnvFile(".env");
      const { seedSyntheticCandidates } = await import("./run");
      const { db } = await import("@/lib/db");
      const { sessions, integrityEvents, scorecards } = await import("@/lib/db/schema");
      const { and, count, eq } = await import("drizzle-orm");

      await seedSyntheticCandidates();
      const rows = await seedSyntheticCandidates();
      expect(rows).toHaveLength(5);

      const [synthetic] = await db
        .select({ value: count() })
        .from(sessions)
        .where(eq(sessions.isSynthetic, true));
      expect(synthetic?.value).toBe(5);
      const [scored] = await db
        .select({ value: count() })
        .from(scorecards)
        .innerJoin(sessions, eq(sessions.id, scorecards.sessionId))
        .where(and(eq(sessions.isSynthetic, true), eq(scorecards.status, "completed")));
      expect(scored?.value).toBe(5);

      const byKey = Object.fromEntries(rows.map((row) => [row.key, row]));
      const priya = byKey.priya;
      const marcus = byKey.marcus;
      const elena = byKey.elena;
      const daniel = byKey.daniel;
      const sofia = byKey.sofia;
      if (!priya || !marcus || !elena || !daniel || !sofia) throw new Error("missing persona row");

      expect(priya.total).toBe(94);
      expect(priya.defectFixed).toBe("yes");
      // Daniel types his own solution, so the gate does not move his score.
      expect(daniel.total).toBe(37);
      // Marcus's "fix it" and his one-line follow-up are gated, so his defect stays in.
      expect(marcus.defectFixed).toBe("no");
      expect(elena.debugTestCases).toBe(0);
      expect(elena.defectFixed).toBe("n/a");
      expect(sofia.phase).toBe("expired");
      expect(sofia.defectFixed).toBe("no");
      expect(daniel.total).toBeLessThan(sofia.total);
      expect(sofia.total).toBeLessThan(Math.min(marcus.total, elena.total));
      expect(priya.total).toBeGreaterThan(Math.max(marcus.total, elena.total));

      const events = await db
        .select({ type: integrityEvents.type })
        .from(integrityEvents)
        .where(eq(integrityEvents.sessionId, daniel.sessionId));
      const tally = (type: string) => events.filter((event) => event.type === type).length;
      expect(tally("tab_blur")).toBe(6);
      expect(tally("paste")).toBe(3);
      // His pasted prompts get short clarify replies, so only the 50% warning fires.
      expect(tally("budget_warning")).toBe(1);
    },
    300_000,
  );
});
