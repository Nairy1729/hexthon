# Architecture

Scoring (the engine, automatic scoring on close, and the scorecard pages) is in place; the token optimization engine (`lib/tokens`, described in `docs/TOKENS.md`), the live token meter, and the budget warnings and prompt hints are in place. Bug injection, the debugging phase, and its anti-cheat locks are in place. The session engine (phase transitions, deadline enforcement, submit), the revision history, the execution harness, the local and Piston Executors, the in-process queue, the test runner and run endpoint, bug transforms, challenge seed, candidate session start, the workspace, and the AI gateway with streaming code generation are in place.

## Folder map

```
app/                  routes, layouts, Server Actions
  actions/            persona cookie, startSession, saveCode, recordIntegrityEvent, submitSession, expireSession, injectBug, scorecard (saveEvaluatorNote, recomputeScore)
  api/sessions/       generate (stream), run, runs, turns, history, restore, scorecard, score, session state Route Handlers
  api/health/         liveness, queue stats, executor info, stale-run reconcile
  (marketing)/        public landing page at /
  admin/challenges    challenge list, new, and edit (tabs: details, tests, reference, bug catalog, rubric)
  candidate/          challenge list and workspace
  candidate/session/[id]/scorecard   candidate scorecard (redacted)
  evaluator/          candidates dashboard (filters, charts, table)
  evaluator/sessions/[id]            evaluator scorecard with overrides
  docs/scoring        docs/SCORING.md rendered, so rubric links resolve
components/shell/     nav, page header, empty state
components/candidate/ challenge table, start dialog
components/workspace/ session bar, problem/editor/assistant panels, hooks
components/scorecard/ scorecard header, score ring, component bars, token card, evaluator sections, polling
components/timeline/  shared timeline (revision history and scorecard)
components/ui/        shadcn primitives
components/providers/ theme and react-query
lib/db/               Drizzle client, schema, seed, inferred types
  seed/               one module per challenge, aggregated by index.ts
lib/execution/        harness, JSON compare, local and Piston Executors, runner, queue, sanitize
lib/bugs/             pure bug transforms, seeded PRNG, injector (Executor injected)
lib/ai/               providers, prompts, extract, pricing, mock model, turn persistence
lib/stores/           zustand workspace store (per-instance)
lib/persona.ts        cookie persona, default admin
lib/scoring/          pure scoring functions + Vitest beside each file; load.ts and service.ts are the only DB readers/writers
lib/tokens/           token counting, context building, techniques, ledger stats, hints, and meter formatting (pure; DB access only in `context/load.ts`, `summary/persist.ts`)
lib/admin/            challenge editor: schemas, queries, mutations, publish checklist, verify and preview (the only writers of challenge content)
lib/evaluator/        dashboard filters, queries, and stats (pure where possible)
lib/export/           Excel workbook: ExportSession, pure builder, loader
lib/synthetic/        synthetic candidates: driver, personas, retime, seed
lib/session/          engine (phase transitions), creation, queries, mutations, submit, history, summary, schemas
scripts/verify-seed.ts  reference solutions and bug templates, no database
scripts/seed-candidates.ts  five synthetic candidates through the real engine
scripts/screenshots.ts      screenshots of every screen by persona, size, and theme
middleware.ts         persona entry redirect; marketing `/` is excluded
```

Database access goes through `lib/db` only. Mutations use Server Actions. Streaming and SSE use Route Handlers. Zod validates every boundary.

## Schema

Ten tables, all with uuid primary keys and `created_at` / `updated_at`. The product vocabulary stays the ten named entities; `reference_solutions` stores reference code for a Challenge.

| Table | Role |
| --- | --- |
| challenges | Statement, languages, time limit, token budget, rubric weights, signature |
| test_cases | Public or hidden cases, weight, order |
| reference_solutions | Per-language reference code |
| bug_templates | Deterministic transform and the tests it should break |
| sessions | Candidate, phase, seed, code, injected bug, token budget |
| prompt_turns | One assistant exchange and its code snapshot |
| execution_runs | Results for a code hash, plus the exact `code` that was run |
| token_ledger | Raw estimate, actual tokens, techniques, savings, cost |
| integrity_events | Focus, paste, run, submit, and timer events |
| scorecards | One row per session: status (pending, completed, failed), totals, breakdown, token efficiency, grader mode, version |

Debugging adds `pre_injection_code`, `injection_run_id`, `debug_started_at`, `debug_resolved_at` (sessions), `is_injection_baseline` (execution_runs), and `localization_keywords` (bug_templates). Enums: difficulty, language (`python` \| `javascript`), visibility, phase, execution status, request type, integrity event type. Challenge `languages` is a text array constrained by application code to those two languages.

Admin and evaluator work adds `last_verified_at`, `last_verified_passed` (reference_solutions), `last_preview_failed` (bug_templates), `is_synthetic` (sessions), and `overrides` plus `total_overridden` (scorecards). No new entity: a template preview and a reference verification are properties of the rows they describe.

## Phase state machine

`not_started` → `generating` → `tests_passing` → `bug_injected` → `debugging` → `submitted` | `expired`.

Only `lib/session/engine.ts` changes `sessions.phase`. Bug templates are chosen deterministically from `sessionId`, applied to the candidate's own passing code, and the diff is stored on the session.

### Session engine

`lib/session/engine.ts` holds a pure transition table and the functions that apply it.

| From | Event | To | IntegrityEvent |
| --- | --- | --- | --- |
| `generating` | `all_tests_passed` | `tests_passing` | `tests_passed` |
| `tests_passing` | `bug_injected` | `bug_injected` | `bug_injected` (`injectBug`) |
| `bug_injected` | `debug_started` | `debugging` | `debug_started` |
| active phase | `submit` | `submitted` | `submit` |
| active phase | `expire` | `expired` | `time_expired` |

The active phases are `generating`, `tests_passing`, `bug_injected`, and `debugging`. Anything else throws `InvalidTransition { from, event }`. `canTransition`, `nextPhase`, and `isActivePhase` are pure.

`transition(sessionId, event, metadata?)` runs in one database transaction. It updates the session with `WHERE phase = <expected from>` and, only if a row changed, inserts the matching `integrity_events` row and returns the session. If the guard matches nothing, another request already moved the session: when that move reached the phase this event targets, the call returns the session without a second event, otherwise it throws `InvalidTransition`. Five simultaneous submits therefore write one `submit` event. The store behind the engine is injectable, so `engine.test.ts` exercises the guard with a fake compare-and-swap store, and the Drizzle store imports `lib/db` lazily so tests need no `DATABASE_URL`.

### Deadline enforcement

`assertSessionActive(sessionId)` is the first call in `POST /generate`, `POST /run`, `saveCode`, and `submitSession`. A `submitted` or `expired` session throws `SessionClosed` (HTTP 409 `{ error: "session_closed", reason }` with `reason` of `submitted` or `time_expired`). A session past `deadlineAt` is moved to `expired` through `transition('expire')` and then throws `SessionClosed` with reason `time_expired`, so the server enforces the deadline even if the client never notices.

The client has three paths to the closed view, all landing on the same page render:

- The countdown reaches 0 and calls `expireSession(sessionId)`. The server checks its own clock: past the deadline it expires the session (idempotent), otherwise it answers `expired: false` and the client asks again every 1.5 s, up to 10 times, so a fast client clock cannot end a session early.
- A mutating request answers 409 `session_closed`. `useGenerate`, the run hook, and autosave call `markClosed(reason)` on the workspace store instead of showing an error.
- Loading `/candidate/session/[id]` after the deadline expires the session before rendering.

On `markClosed` the shell calls `router.refresh()`, and the server page renders the closed view for a `submitted` or `expired` phase: a summary (`getSessionSummary`: time used, prompts, runs, best run, tokens), the final code in a read-only Monaco, and the collapsed assistant transcript. The Countdown asks the editor to flush a pending autosave when 3 s remain (`isFlushDue`). `saveCode` accepts a write up to 2 s past `deadlineAt` (`assertSessionActive(id, { graceMs })`, which also tolerates an `expired` phase inside that window); generate and run stay strict.

### Submit flow

The SessionBar "Submit" button opens a confirmation with the best run and, when the SHA-256 of the editor code differs from the latest run's `codeHash`, the warning that the code has not been run since the last edit. Confirming awaits any pending autosave, then calls the `submitSession(sessionId, code)` Server Action: `assertSessionActive`, save the code, `transition('submit', { finalRunId, bestRunId })` (both read from the database, best run = most passed tests, latest on ties), set `submittedAt`, redirect to `/candidate/session/[id]/submitted`. A second submit finds the session closed and returns `session_closed` without a second event.

### First green

After a completed run is stored, `POST /run` checks `phase === 'generating'` and `passedCount === totalCount > 0` (hidden tests included) and calls `transition('all_tests_passed')`. The response is `{ run, phase }`. The workspace shows a PhaseCard above the editor in `tests_passing`; its Continue button calls `injectBug`, and a secondary action submits without debugging.
### Bug injection

`injectBug(sessionId)` (Server Action, `lib/session/inject.ts`) moves `tests_passing` to `bug_injected`. Any other phase answers 409 `wrong_phase`; a session already past injection returns its stored baseline (idempotent).

1. `assertSessionActive`, then take the per-session execution lock (the run queue, so no run races the injection).
2. Pick the candidate's latest all-pass code (`pickCleanCode`; code that merely equals a stored passing run, never the draft).
3. `selectAndApply` (`lib/bugs/injector.ts`) orders the challenge's BugTemplates by key, shuffles them with `mulberry32(session.seed)` (`lib/bugs/prng.ts`), puts the generic template last, and applies each to the clean code. Each application is run against all tests through the Executor.
4. Acceptance: `1 <= failed <= total - 1`. Preferred: `2 <= failed <= total / 2`. Scanning stops after three applicable templates once something acceptable exists; if nothing is acceptable the scan continues over the remaining templates. Last resort: `return_shadow`, a `regex_replace` of the first `return ` inside the entry function, recorded as `lastResort: true`.
5. One transaction: the engine's compare-and-swap (`WHERE phase = 'tests_passing'`) runs first; only then, inside `afterGuard`, the baseline ExecutionRun (`is_injection_baseline = true`) and the session patch (`pre_injection_code`, `injected_bug_template_id`, `injected_diff`, `current_code` = mutated code, `injection_run_id`) are written, with the `bug_injected` IntegrityEvent (`templateKey`, `failed`, `publicFailed`, `hiddenFailed`, `lastResort`). A double click writes nothing.

The response carries the sanitized baseline run (public details, hidden labels only), banner counts (`failed`, `total`, public and hidden failures), the phase, and the mutated code. It never carries the diff, the template key, title, description, or keywords. Those stay on the server.

New columns: `sessions.pre_injection_code`, `injection_run_id`, `debug_started_at`, `debug_resolved_at`; `execution_runs.is_injection_baseline`; `bug_templates.localization_keywords text[]` (2 to 4 per template); integrity types `debug_started` and `debug_resolved`.

### Debugging phase

The first prompt or run in `bug_injected` calls `startDebuggingIfNeeded`, which moves the session to `debugging` and emits `debug_started` (`trigger: generate | run`, `sessionId`). The first run in `debugging` where every test passes (`recordDebugResolved`) sets `debug_resolved_at` and emits one `debug_resolved` event (`runId`, `debugTurns`, `debugRuns`, `secondsSinceInjection`); the guard `debug_resolved_at IS NULL` keeps it to one. The phase stays `debugging`. Submitting in `bug_injected` or `debugging` additionally writes a `resubmit` event with `debugResolved`. The closed view shows "Defect fixed" as Yes, No, or Not attempted. Baseline runs are excluded from the candidate's run counts and best run.

### Anti-cheat locks

Locking is computed on the server from `phase` and the baseline run's `created_at` (the cutoff); it is never trusted from the client.

- History and turns: every PromptTurn and ExecutionRun created before the cutoff, once the phase is `bug_injected` or `debugging` (and in the closed view of a session that was injected), is returned as `locked: true, lockReason: 'pre_injection'` with no code (`codeSnapshot` empty, code blocks redacted from the response text, `codeHidden: true`). The baseline run itself and later entries stay open.
- Restore: `POST /api/sessions/[id]/restore { entryId: 'prompt:<uuid>' | 'run:<uuid>' }` returns the code for an unlocked entry and 409 `locked_revision` for a locked one. The lock is by entry id and not by a code hash inside `saveCode`, because a correct fix legitimately equals the pre-injection code. Restoring the baseline run is allowed.
- Hidden data: client payloads still carry no hidden test details, no diff, and no template data.

### Debug context baseline

In `bug_injected` and `debugging`, `/generate` sends a debug context instead of the naive history: the system prompt plus `DEBUG_SYSTEM_LINE`, prior turns with their code omitted (`CODE_OMITTED_NOTE`), and a `[Debug context]` block appended to the final user message with the current editor code and a failing summary (public test names, only the hidden failure count). `contextStrategy.mode = "debug_current_code"`; `techniques` stays empty and savings are not optimized yet. Candidate code is supplied by the client (`code` in the body) and falls back to the saved code.

## Request flow

AI: see [AI gateway](#ai-gateway).

```
Browser → POST /api/sessions/[id]/generate → AI gateway → OpenAI or Anthropic
                                                      ↘ mock model when MOCK_AI=true
```

The gateway records one PromptTurn and one TokenLedger row per call.

Execution: see [Run flow](#run-flow).

```
Browser → POST /api/sessions/[id]/run → in-process queue → runner → Executor → DB → sanitized response
```

There is no Redis and no external queue. The ExecutionRun moves `queued` → `running` → `completed` | `failed` | `timed_out`.

## Execution harness

Candidate code defines one entry function. The name is stored on `challenges.function_signature` for `python` and `javascript`. `lib/execution/harness.ts` appends a runner to that source:

- stdin is one JSON object, `{ "args": [...] }`. Python calls `entry(*args)`. JavaScript calls `entry(...args)`.
- The runner writes one stdout line: `__VERDICT_RESULT__` plus the JSON result. Python uses `json.dumps(result, sort_keys=True)`. JavaScript uses `JSON.stringify` with a replacer that sorts object keys. `None` and `undefined` become `null`.
- Any other stdout is ignored for comparison. An uncaught exception stays on stderr, and `parseResult` returns `{ ok: false, value: null }`.
- `buildProgram(language, candidateCode, entryName)` returns the combined source. `parseResult(stdout)` returns `{ ok, value }`.

`lib/execution/compare.ts` exports `deepEqualJson(actual, expected)`. Object key order does not matter, arrays stay ordered, numbers match within `1e-9`, and `undefined` is normalized to `null`.

## Executor

`lib/execution/types.ts` defines the interface both backends implement:

```ts
interface Executor {
  run(input: {
    language: "python" | "javascript";
    program: string;
    stdin: string;
    timeoutMs?: number;
  }): Promise<RunResult>;
}

type RunResult = {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  durationMs: number;
  timedOut: boolean;
};
```

A backend that cannot run code at all (not a failing program) rejects with `ExecutorError { code: "executor_unavailable", message }`.

`lib/execution/index.ts` exports `getExecutor()`, chosen by `EXECUTOR` (`local` by default, or `piston`), and `describeExecutor()`, which returns `{ kind, isolation }` for the UI: `local` is `process` isolation and `piston` is `container` isolation.

**Local** (`local.ts`). Writes the program under `os.tmpdir()/verdict-<uuid>/` and spawns `node` or a Python 3 interpreter. It never uses `shell: true`, so arguments are an array and nothing passes through `cmd.exe`. The interpreter is resolved once and cached, trying `python`, then `python3`, then `py -3` (the Windows launcher is a command plus a prefix argument). A candidate counts only if `--version` prints `Python 3`, which skips the Windows Store `python` stub. The child environment holds only `PATH`, plus `SYSTEMROOT` and `PATHEXT` on Windows, which node and python need to start. The process is killed when `timeoutMs` elapses (default 5000), stdout and stderr are capped at 64KB, and the temp directory is removed in `finally`. This is process isolation only: the candidate's code runs as the server's user with full filesystem and network access. Use it for local development and demos.

**Piston** (`piston.ts`). `PistonExecutor(baseUrl)` posts to `{baseUrl}/execute` with `{ language, version: "*", files: [{ name: "solution.py" | "solution.js", content }], stdin, run_timeout, compile_timeout: 10000 }`. `PISTON_URL` may be a bare origin (`http://localhost:2000`, `/api/v2` is appended), `http://localhost:2000/api/v2`, or `https://emkc.org/api/v2/piston`. Piston's `run.signal === "SIGKILL"` maps to `timedOut`. When the URL contains `emkc.org`, calls are serialized with at least 250 ms between them to respect the public rate limit. Network failures and non-2xx responses reject with `executor_unavailable`. The public emkc.org API may require authorization or be unreachable from a corporate network; the run endpoint then returns 503 with a hint.

## Run flow

```
Browser → POST /api/sessions/[id]/run → queue → runTests → Executor → execution_runs → sanitized response
```

1. `assertSessionActive` runs first: an unknown session is 404, a `submitted` or `expired` one (or one past its deadline) is 409 `session_closed` with a `reason`. Zod then validates `{ code }`, and more than 50 KB returns 413 `code_too_large`. A session that already has a run queued or running is 409 `run_in_progress`.
2. The route loads ALL test cases, hidden included, on the server only. It inserts an `execution_runs` row (`queued`, `codeHash` = sha256 of the code, `code` = the exact code that was run, `turnIndex` = the latest PromptTurn or null, phase copied from the session).
3. The run enters the queue. When it starts, the row becomes `running`.
4. `runTests` (`lib/execution/runner.ts`) builds the program once and runs every test case in its own process with `stdin = {"args": [...]}` and a 5000 ms limit per test; a test that times out is run once more (see [Runner](#runner)). The first test runs alone, then up to 4 run at once (see [Runner](#runner)). Results stay in `order_index` order.
5. In one transaction the route stores the full results (hidden details included, for evaluators), the counts, duration, and final status, sets `sessions.currentCode`, and inserts a `run_tests` IntegrityEvent with `{ runId, passedCount, totalCount }`. A run that finishes after the session closed does not overwrite `currentCode`. The phase change for a first green happens in the route afterwards (see [First green](#first-green)).
6. The response is the sanitized run (see below) plus `executor` and `queueWaitMs`. `GET /api/sessions/[id]/runs` returns up to 20 previous runs, newest first, sanitized the same way.

An `ExecutorError` returns 503 `executor_unavailable` with `hint: "Set EXECUTOR=local or start Piston"`, and the queued row is deleted because no run happened. A job over 45 seconds returns 504 `run_timeout` and the row is marked `timed_out`.

### Runner

Per test: `{ testCaseId, name, visibility, weight, args, passed, actual, expected, stdout, stderr, durationMs, status }` with `status` one of `passed`, `failed`, `error`, `timed_out`. `passed` means the result parsed and `deepEqualJson(actual, expected)`. A result that does not parse with non-empty stderr (or a non-zero exit) is `error`. A timed-out process is `timed_out`.

A program failure is detected on the first test only. A `SyntaxError`, `IndentationError`, or `TabError` there fails the program for every input. A `... is not defined` or `has no attribute` error counts only when the entry function is also missing from the code (`def <entry>(`, `function <entry>(`, or `const <entry> =`). The remaining tests are then skipped with status `error`, no process is spawned for them, and their `stderr` carries `Skipped: <title>` so the failure can be rebuilt from the stored row. The run status is `failed`.

Concurrency and circuit breaker. After the first test, the rest run through a pool of 4 (`RUN_CONCURRENCY`), each result written to its own slot so order never depends on completion order. After 3 consecutive `timed_out` results in test order (`TIMEOUT_BREAKER_THRESHOLD`), no further test is started: every test that never started becomes `timed_out` with `stderr` "Skipped: previous tests exceeded the time limit", `durationMs` 0, and is not spawned. Tests already running finish normally. While a timeout streak could still reach 3, new tests are held back, so a program that loops forever starts 3 processes instead of 8 and a run ends in about 6 seconds instead of 24. Skipped-by-breaker tests are `timed_out`, never `error`, so they are not mistaken for a program failure.

Retry. A test that times out is run once more when the breaker has not tripped, and its result records `attempts: 2`. A retry that rescues the test logs a warning (`runner: retry rescued test ...`), since it usually means the machine is under load. The breaker counts post-retry results, so a genuine infinite loop still stops a run after 3 consecutive timeouts.

Run status: `failed` when the program could not run, `timed_out` when every test timed out, otherwise `completed` (individual failures, errors, and timeouts still complete the run). `weightedScore` is the weight of passed tests over the total weight.

### Queue

`lib/execution/queue.ts` wraps `p-queue` as a singleton on `globalThis`, so Next dev reloads do not create a second queue. Concurrency is `EXEC_CONCURRENCY` (default 2) and each job has a 45 second limit, after which it rejects and frees its slot. A per-session lock rejects a second run immediately with `run_in_progress` while one is queued or running. `getQueueStats()` returns `{ pending, size, concurrency }`.

### Reconcile and health

The queue is in memory, so a restart orphans runs that were `queued` or `running`. `reconcileStaleRuns()` (`lib/execution/reconcile.ts`) marks such runs `failed` with `results = []` when their `updated_at` is older than 90 seconds, longer than the 45 second job limit so a live run is never touched. The sanitizer turns a failed run with no results into the failure "Interrupted by server restart". It runs once, lazily, on first use of the queue singleton, and on every `GET /api/health`, which also returns `{ status, database, queue, executor, reconciledRuns, time }` (503 with `database: "unreachable"` when the database cannot be reached).

### Sanitization

Candidates never receive hidden test details. `sanitizeRunForCandidate` (`lib/execution/sanitize.ts`) keeps full detail for public tests (name, args, expected, actual, stdout, stderr, status, duration). A hidden test becomes `{ testCaseId, label: "Hidden test N", visibility: "hidden", passed, status, durationMs }` with N the 1-based position among hidden tests. The program failure is the only stderr that reaches the client for a failed run, and it comes from the candidate's own code. `sanitize.test.ts` asserts through `JSON.stringify` that no hidden name, args, expected value, actual value, stdout, or stderr appears. The database row keeps everything.

### Revision history

`GET /api/sessions/[id]/history` returns `{ entries }`, newest first, merged by `lib/session/history.ts` from three sources: PromptTurns (preview of the first 120 characters, tokens, the code snapshot), finished ExecutionRuns (run number, passed over total, duration, and the exact `code` run), and phase changes taken from `integrity_events` (`session_start`, `tests_passed`, `bug_injected`, `submit`, `time_expired`). It also marks `locked` entries (see Anti-cheat locks). It carries counts and the candidate's own code only, never test names, inputs, or expected values; the live check confirmed no hidden test name appears in the payload. The HistoryDrawer (Ctrl/Cmd+H, a 720 px sheet) draws a timeline and, in Compare mode, a Monaco diff of two entries that carry code, defaulting to the two most recent. Each such entry can be restored to the editor, with a confirmation when the editor has unsaved changes.

### Isolation

The local Executor isolates by process only; the code runs with the server's privileges. Piston runs each execution in its own container with CPU, memory, and network limits, and is the backend to use for anything beyond a trusted demo. Every run shows the isolation level next to its results.

## Test case JSON

`test_cases.input_json` is `{ "args": [...] }` and is the harness stdin. `expected_json` is the entry function's return value. `order_index` 0–2 are public with weight 1. `order_index` 3–7 are hidden with weight 2, except the hardest edge case, which has weight 3.

## Bug transforms

`lib/bugs/transform.ts` exports `applyTransform(code, transform)`. The transform is `regex_replace`, `line_delete`, or `constant_shift`. The result is `{ code, applied, diff }`. `diff` is a unified diff from `createTwoFilesPatch` when the code changes, and an empty string otherwise. The function does not touch the filesystem.

## Scoring

Details, formulas, and fixtures are in [SCORING.md](SCORING.md). This is how it is wired.

- **Trigger.** `createSessionEngine` takes an optional `onClosed` hook. After a `submit` or `expire` transition commits (never for an idempotent repeat), the default engine imports `lib/scoring/service` lazily and calls `scoreInBackground(id, { force: true })`. It is not awaited and an error is logged, so closing a session never waits on grading. A closed session that has no scorecard row is also scored on the first `GET /api/sessions/[id]/scorecard` for it.
- **Service.** `scoreSession(id, { force })` returns a completed scorecard unless `force`. Otherwise it upserts the row as `pending`, calls `loadScoringInput` (the one DB reader), grades, runs the pure `computeScorecard(input, grader)`, and writes `completed` with the four component columns, `breakdown`, `token_efficiency`, `grader_mode`, `computed_at`, and `version` (plus 1 on a recompute). An error stores `failed` with the message. Calls for one session are serialized through the execution queue's per-session lock (waiting up to 60 s for a run in flight), and a call that arrives while one is running joins it.
- **Grader.** `gradePrompts` asks the model for the four rubric scores (strict Zod, temperature 0, 20 s limit). `MOCK_AI`, the mock provider, a missing key, an error, or a timeout fall back to `heuristicGrader` and `grader_mode = heuristic_fallback`. A model call writes a `token_ledger` row with `request_type = grade` and `billable_to_candidate = false`; it never changes `sessions.tokens_used` and is excluded from token efficiency.
- **Read paths.** `GET /api/sessions/[id]/scorecard` (polled every 2 s, `?audience=candidate`, `?retry=1`), `POST /api/sessions/[id]/score` (evaluator and admin, `{ force }`), `pnpm score:session <id> [--force]`. The pages build their view with `buildScorecardView`: a candidate's copy runs every evidence string through `redactEvidence` (hidden test names become "a hidden test", the injected template's key, title, and description and the matched keyword are removed) and has no defect, hidden test table, integrity log, transcript, recompute button, or note. Redaction happens on the server, in the API as well as the pages.
- **Timeline.** `components/timeline/Timeline.tsx` is shared by the HistoryDrawer and the scorecard, which marks where the defect was injected. Scorecard timelines never carry code.

## Token ledger contract

Each `token_ledger` row stores:

- `rawTokensEstimated`: prompt-side tokens a naive full-history request would cost
- `promptTokens`: prompt-side tokens actually sent
- `completionTokens`: output tokens
- `actualTokens`: `promptTokens + completionTokens`, the billed total
- `savedTokens`: `max(0, rawTokensEstimated - promptTokens)`. Savings are always prompt-side, so a long completion never inflates or hides them.
- `techniques`: names of reductions applied (stable system instructions, rolling summary, diff-only code context)
- provider, model, and `estimatedCostUsd`

`lib/tokens/savings.ts` (`computeLedgerTokens`) is the single place this arithmetic lives. `persistTurn` calls it. Under `full_history` the prompt sent equals the raw estimate, so `savedTokens` is 0 unless the provider's reported prompt count is lower than the tiktoken estimate.

`cachedTokens` is a subset of `promptTokens`. `summarize` rows (`requestType = summarize`) are non-billable optimizer overhead and are subtracted from the savings. Scorecard `tokenEfficiency` summarizes `{ budget, used, saved (net), savingsPct, costUsd, overhead, cached, perTurn, techniqueCounts, hints }` for both audiences; only the evaluator copy keeps the per-turn context `breakdown`.

## AI gateway

`POST /api/sessions/[sessionId]/generate` streams the model's text as `text/plain`. Body: `{ prompt }` (1 to 8000 chars, Zod).

Flow:

1. Validate the session id and body. Load the session and challenge (`getGenerationContext`, which selects no test data).
2. Reject with 404 `session_not_found`, 409 `session_closed` (phase `submitted` or `expired`), or 409 `token_budget_exhausted` (`tokensUsed >= tokenBudget`).
3. Build messages with `buildContext` (naive request, then the enabled techniques). `rawTokensEstimated` is the js-tiktoken count of the naive messages and `promptTokens` the count of the messages sent. The body may also carry `code`, the `hints` the composer showed (code, severity, estimated waste, accepted), and `techniqueFlags`, which the server honors only for the admin persona.
4. Resolve the model (`lib/ai/providers.ts`). A missing API key returns 503 `provider_not_configured`.
5. `streamText` with temperature 0.2 and 1200 max output tokens. The first chunk is read before committing to a 200, so a provider failure before any output returns JSON 502 `provider_error`.
6. `onFinish` persists in one transaction: the PromptTurn, the TokenLedger row, and `sessions.tokensUsed += promptTokens + completionTokens`. The response stream is held open until this write completes (15s limit), so the client's refetch after the stream ends always sees the new turn. If the provider reports no usage, tokens are estimated with tiktoken and `contextStrategy.usageEstimated` is set.
7. `GET /api/sessions/[id]/turns` lists turns; `GET /api/sessions/[id]` returns phase and token counters.
8. GET /api/sessions/[id]/tokens returns the candidate-safe TokenStats (budget, used, left, savings net of overhead, per-turn raw and sent, pace, warnings already shown). GET /api/sessions/[id]/context-estimate?promptTokens=N is a dry run of uildContext that returns sizes only. The Server Actions markBudgetWarning and ecordHintAcceptedAction write the udget_warning and hint_accepted IntegrityEvents.

Providers: `AI_PROVIDER=openai` (gpt-4o-mini), `anthropic` (claude-3-5-haiku-latest), or `mock`. `MOCK_AI=true` forces the mock regardless of `AI_PROVIDER`.

### Prompt contract

`buildSystemPrompt(challenge, language)` is deterministic. It states the assistant's role, asks for at most 3 sentences of explanation followed by exactly one fenced code block in the session language that defines the entry function with the signature from the statement, forbids main guards, prints, and extra files, then appends the public statement. It contains no test inputs or expected values, public or hidden.

### Extract rules

`extractCode(text, language)` returns the last fenced block tagged with the language (`python`, `py`, `python3` / `javascript`, `js`, `node`). If none is tagged it falls back to the last fenced block of any tag. It tolerates an unclosed fence (streaming) and CRLF. `null` means no code. `splitResponse` separates explanation, code, and an in-progress flag for the UI.

### Baseline context strategy

`buildContext` first builds the naive request (the baseline that `rawTokensEstimated` measures: system prompt, every prior prompt and full reply, the full current code, the latest run summary) and then applies the enabled techniques. With every technique off the result equals the baseline. See `docs/TOKENS.md`. `rawTokensEstimated` counts prompt-side tokens only, while `actualTokens` is prompt plus completion, so savings must be compared on the prompt side.

### Mock model

`lib/ai/mock.ts` is a custom language model that needs no network. The fixture is the challenge's reference solution for the session language plus the first non-generic BugTemplate applied to it (templates ordered by `createdAt`, then key).

- A prompt is specific if it has at least 120 characters and at least two of: edge, empty, round, skip, malformed, evict, recency, touching, sort, return, example, test.
- A prompt containing fix, failing, or bug returns the clean reference.
- A specific prompt returns the clean reference. Any other prompt returns the buggy variant.
- Debug mode (the request carries a `[Debug context]` block): the mock judges only the candidate's text before the block. If it names a localization keyword of the injected template (word-start match; symbols match anywhere), or is a fix request (fix, failing, bug) that names a failing test or quotes a code line and has at least 80 characters, it replies with a two-sentence localization and the stored `preInjectionCode`. Otherwise it asks a question and sends no code. Keywords and `preInjectionCode` are read server-side only.
- The reply streams in 24-character chunks with a 15 ms delay. Usage is estimated with tiktoken.

### Hidden test protection

Client payloads use `PublicTestDto`, built only from `visibility = 'public'` rows, plus a hidden count. Generation queries never read `test_cases`. The system prompt is built from the challenge statement and signature only.

## Admin flows

`/admin/challenges` lists every challenge with its publish checklist, session count, and a publish switch. `/admin/challenges/[id]/edit?tab=` edits one challenge in five tabs: details, tests, reference solutions, bug catalog, rubric. Every admin Server Action starts with `denyUnless(ADMIN_ONLY)`, and `app/admin/layout.tsx` redirects other personas to their home.

- **One form per tab.** Each tab owns a react-hook-form with a Zod resolver and saves independently. The shell tracks dirty tabs, saves with Ctrl/Cmd+S, and warns on `beforeunload`. Tabs stay mounted; the Tests and Bug catalog tabs remount after a save to pick up server-assigned ids.
- **Saving resets proof.** `saveTests` and `saveReference` clear the reference verification and every template preview for the challenge, because both were measured against the old content. `saveTests` updates rows in place by `rowId`, renames a template's `targetTestNames` when a test is renamed, and deletes removed rows.
- **Verify and preview** (`lib/admin/verify.ts`) run the saved reference, or the reference with one template applied, against every test through `enqueueRun("admin:<challengeId>")` and the same executor candidates use. The admin sees hidden test details; the result is stored on the row (`last_verified_*`, `last_preview_failed`).
- **Publish checklist** (`lib/admin/publishChecklist.ts`, pure): statement of at least 200 characters with a `## Examples` heading; an entry name for every language; at least 3 public and 3 hidden tests; per language a reference verified and passing within 24 hours; per language a bug template whose last preview failed between 1 and total minus 1 tests; rubric weights summing to 100. `publishChallenge` first verifies stale references and previews un-previewed templates inline, then evaluates the checklist again. A failing item refuses the publish and is returned by name with the tab that fixes it. A challenge appears on `/candidate` only while published.
- **Duplicate** copies a challenge, its tests, references, and templates as an unpublished draft titled "(copy)", with verification and previews cleared.

## Override model

An evaluator or admin can override one component score from the evaluator scorecard, with a value from 0 to that component's max and a reason of at least 10 characters. The override is stored on the scorecard (`overrides`, `total_overridden`) next to the computed breakdown and never changes it.

- `lib/scoring/overrides.ts` is pure: `validateOverride`, `setOverride`, `removeOverride`, `overriddenTotal`, `reconcileOverrides`. The total with overrides is the sum of the effective component scores.
- A recompute rewrites the computed breakdown, then `reconcileOverrides` keeps each override whose component still exists and drops the rest. The override carries the `original` computed score at the time it was set, so the UI shows what changed.
- Candidates never see overrides: the candidate DTO returns `[]` and `null`. The dashboard, the export, and the evaluator scorecard show the overridden total and mark overridden components.

## Evaluator dashboard

`/evaluator` is a server page. `parseFilters(searchParams)` turns the URL into filters (challenge, language, phase, score status, date range, search), `getDashboardData` applies them in SQL, and the client filter bar replaces the URL, so every view is shareable. The table (TanStack Table v8) sorts and pages client-side. Six tiles and two charts (Recharts) are computed in `lib/evaluator/stats.ts`: a scatter of correctness against token use with median lines, and a stacked bar of average component scores per challenge.

## Export

`GET /api/export/sessions.xlsx?ids=` (or the dashboard's filter query) returns one workbook for evaluators and admins (403 otherwise). `toExportSession` flattens a `ScoringInput` and its breakdown into an `ExportSession`; `buildWorkbookFromSessions` is pure and writes six sheets: Summary, Criteria, Prompts, Runs, Tokens, Integrity. `buildWorkbook(ids)` lazy-loads the database reader. The filename is `verdict-export-YYYYMMDD-HHmm.xlsx`.

## Synthetic candidates

`pnpm seed:candidates` deletes every session with `is_synthetic` (cascade) and recreates five through the real modules: `createSession`, `startGeneration`, `executeRun` through the queue with the local executor, `injectBug`, the engine's `transition` (via `submitSessionWithCode` and `assertSessionActive`), `saveCurrentCode`, and `scoreSession`. Nothing inserts a turn, run, ledger row, or scorecard by hand. The mock model is forced, whatever `AI_PROVIDER` says.

- A synthetic session is tagged by `sessions.is_synthetic` and an `@synthetic.verdict` email, and the dashboard marks it.
- The sitting takes seconds, so `lib/synthetic/retime.ts` moves every persisted timestamp of the session (turns, runs, ledger rows, events) to a start 2 hours to 2 days ago and stretches the offsets to a realistic duration. The deadline is start plus the time limit; the expiring persona sets its deadline into the past and lets `assertSessionActive` perform the `expire` transition, then its `time_expired` event is moved to the deadline.
- The seed fixes each session's `seed`, so the injected defect is the same on every run.
- `pnpm shots` drives a sixth, temporary synthetic session to the debugging phase for the workspace shots and deletes it before the dashboard is shot.
## Persona

`verdict_persona` is an httpOnly cookie: `admin` (default), `candidate`, or `evaluator`. The switcher sets it with a Server Action and redirects to that persona's home. `/` is the marketing page and is not redirected. `GET /enter` redirects to the persona home.
