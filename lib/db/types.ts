import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import {
  bugTemplates,
  challenges,
  executionRuns,
  integrityEvents,
  promptTurns,
  referenceSolutions,
  scorecards,
  sessions,
  testCases,
  tokenLedger,
} from "./schema";

export type Challenge = InferSelectModel<typeof challenges>;
export type ChallengeInsert = InferInsertModel<typeof challenges>;

export type TestCase = InferSelectModel<typeof testCases>;
export type TestCaseInsert = InferInsertModel<typeof testCases>;

export type ReferenceSolution = InferSelectModel<typeof referenceSolutions>;
export type ReferenceSolutionInsert = InferInsertModel<
  typeof referenceSolutions
>;

export type BugTemplate = InferSelectModel<typeof bugTemplates>;
export type BugTemplateInsert = InferInsertModel<typeof bugTemplates>;

export type Session = InferSelectModel<typeof sessions>;
export type SessionInsert = InferInsertModel<typeof sessions>;

export type PromptTurn = InferSelectModel<typeof promptTurns>;
export type PromptTurnInsert = InferInsertModel<typeof promptTurns>;

export type ExecutionRun = InferSelectModel<typeof executionRuns>;
export type ExecutionRunInsert = InferInsertModel<typeof executionRuns>;

export type TokenLedger = InferSelectModel<typeof tokenLedger>;
export type TokenLedgerInsert = InferInsertModel<typeof tokenLedger>;

export type IntegrityEvent = InferSelectModel<typeof integrityEvents>;
export type IntegrityEventInsert = InferInsertModel<typeof integrityEvents>;

export type Scorecard = InferSelectModel<typeof scorecards>;
export type ScorecardInsert = InferInsertModel<typeof scorecards>;
