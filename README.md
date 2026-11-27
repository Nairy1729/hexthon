# Verdict

AI-assisted coding challenge assessment. This repository contains the app shell, schema, seeded challenges, candidate session start, the workspace, the AI gateway with streaming code generation, bug injection and debugging, and explainable scoring with a scorecard for evaluators and candidates.

## Run

1. Start Postgres and Piston:

```bash
docker compose up -d
```

2. Install the Python 3.10 and Node 18 runtimes into Piston (Git Bash or WSL on Windows):

```bash
bash scripts/piston-install.sh
```

3. Copy environment variables and push the schema:

```bash
cp .env.example .env
pnpm db:push
```

4. Start the app:

```bash
pnpm dev
```

Open http://localhost:3000. The landing page links to the admin and candidate homes. Use the persona menu in the top bar to switch between Admin, Candidate, and Evaluator.

## Offline demo (MOCK_AI)

Set `MOCK_AI=true` in `.env` (the default in `.env.example`). No API key or network is needed. Start a challenge at `/candidate`, then prompt the assistant:

- A vague prompt (under 120 characters, or fewer than two of edge, empty, round, skip, malformed, evict, recency, touching, sort, return, example, test) returns the reference solution with a deterministic bug applied.
- A specific prompt returns the clean reference solution.
- A prompt containing fix, failing, or bug returns the clean solution.

Replies stream in 24-character chunks. Turns and TokenLedger rows are saved as with a real provider. For a real model, set `MOCK_AI=false`, `AI_PROVIDER=openai` or `anthropic`, and the matching `OPENAI_API_KEY` or `ANTHROPIC_API_KEY`.

`pnpm dev` and `pnpm build` first copy Monaco into `public/monaco` (`pnpm monaco:copy`), so the editor works without a CDN.

## Token optimization

Each prompt is sent with four context-reduction techniques (`stable_prefix`, `code_elision`, `rolling_summary`, `diff_context`) and the savings are measured against the naive full-history request, prompt side only. The assistant panel shows a live meter (used, left, estimated cost, a sparkline of the last 12 turns, net savings, and a pace warning), inline alerts at 50%, 75%, and 90% of the budget, and pre-send hints with a Trim button. Details and formulas are in `docs/TOKENS.md`.

`TOKEN_TECHNIQUES` in `.env` picks the default techniques. For demos, the Admin persona sees an Optimizer popover in the assistant panel with one switch per technique: turn them all off and the next request sends the full history (sent equals raw), then turn them on to compare. Candidates and evaluators never see it, and the server ignores the flags from anyone but an admin.

Score a single prompt without a session: `pnpm score:prompt <challenge-slug> <python|javascript> "<prompt>" [--phase debugging]`.
## Execution

The Run tests button (Ctrl+Enter) runs the editor code against every test case, public and hidden, one fresh process per test. Each test has a 5000 ms limit, and a test that times out is run once more (the runner logs a warning when that retry rescues it). Candidates see public test details and a pass or fail flag for hidden tests. The full results are stored in `execution_runs` for evaluators.

Pick the backend with `EXECUTOR` in `.env`:

| `EXECUTOR` | Backend | Isolation |
| --- | --- | --- |
| `local` (default) | A child process on this machine | Process only. Trusted demos and development. |
| `piston` | `POST {PISTON_URL}/execute` | Container (Piston) |

For Piston, `PISTON_URL` is `http://localhost:2000/api/v2` (from `docker compose up` and `scripts/piston-install.sh`) or the public `https://emkc.org/api/v2/piston`. The public API is rate limited, so calls are spaced 250 ms apart, and it may require authorization or be blocked on a corporate network. If the executor cannot be reached, the results panel shows the error with a Retry button.

`EXEC_CONCURRENCY` (default 2) caps how many sessions run at once. A session can have one run at a time.

Windows notes for the local executor:

- Python is found by trying `python`, then `python3`, then `py -3`, and the first that reports Python 3 is cached. The Microsoft Store `python` stub is skipped automatically. If none works, install Python 3 from python.org.
- Processes are spawned without a shell, so quoting and `cmd.exe` never touch candidate code. The child gets only `PATH`, `SYSTEMROOT`, and `PATHEXT`.
- Each test starts a new interpreter, so a run of 8 tests takes about 3 to 4 seconds on a typical Windows machine, mostly interpreter start-up.

## Scoring

A session is scored automatically when it is submitted or its time runs out. The candidate sees their scorecard at `/candidate/session/[id]/scorecard` (hidden test names and defect details are redacted). Evaluators see the full view at `/evaluator/sessions/[id]`, with the injected defect, hidden test results, integrity log, transcript, a note field, and a recompute button. With `MOCK_AI=true` the rubric half of Prompt Quality uses the built-in heuristic grader and the scorecard says so. See [docs/SCORING.md](docs/SCORING.md) for every criterion and formula.

`pnpm score:session <sessionId> [--force]` scores or recomputes one closed session from the command line.

## Admin editor

Choose the Admin persona and open **Challenges** (`/admin/challenges`). Create a challenge, edit one, or duplicate one as a draft. The editor has five tabs (details, tests, reference solutions, bug catalog, rubric); each tab saves on its own, and Ctrl/Cmd+S saves the tab you are on.

**Publish checklist.** A challenge reaches candidates only when every item passes: a statement of at least 200 characters with an `## Examples` heading, an entry name per language, at least 3 public and 3 hidden tests, a reference solution per language verified within the last 24 hours, a bug template per language that breaks between 1 and total minus 1 tests when previewed, and rubric weights that sum to 100. The Checklist button shows each item and the tab that fixes it. Publishing re-verifies stale references and previews un-previewed templates first, and a refusal names every failing item. Editing tests or a reference clears the verification and previews they invalidate.

## Evaluator dashboard

Choose the Evaluator persona. **Candidates** (`/evaluator`) lists every session with six summary tiles, a correctness against token-use scatter, a stacked bar of average component scores per challenge, and a sortable table. Filters (challenge, language, phase, score status, dates, name or email search) live in the URL, so a filtered view can be shared. Select rows to export just those, or export everything the filters show.

**Overrides.** On an evaluator scorecard (`/evaluator/sessions/[id]`), open a component and choose **Override** to set a score from 0 to its maximum with a reason of at least 10 characters. The computed breakdown and its evidence are never changed: the override sits beside it, the total updates, a recompute keeps it, and **Clear** removes it. Candidates never see overrides.

**Export.** **Export .xlsx** downloads one workbook with six sheets: Summary, Criteria, Prompts, Runs, Tokens, Integrity.

## Synthetic candidates

`pnpm seed:candidates` replaces every synthetic session with five scored ones, driven through the real engine with the offline mock model (it ignores `AI_PROVIDER`). It prints Priya's first prompt scored by `pnpm score:prompt`, then a table of name, challenge, language, phase, total, component scores, tokens, savings, and whether the defect was fixed. It is idempotent. Synthetic sessions are marked on the dashboard and use `@synthetic.verdict` emails. `pnpm seed:candidates --only priya,sofia` runs a subset.

The database smoke test is skipped by default: `$env:SYNTHETIC_E2E = "1"; pnpm exec vitest run lib/synthetic/seed.e2e.test.ts`.

## Screenshots

`pnpm shots` writes a PNG of every screen to `.screenshots/` (git-ignored) for each persona, at 1366x768 and 1920x1080, in light and dark. Start the app first (`pnpm dev`); it reads `http://localhost:3000` unless `--base` is given. Set `CHROME_PATH` if Chrome or Edge is not in a standard location. Session routes use Priya's synthetic session unless you pass `--session <id>`. The workspace shots need a debugging-phase session, so the script drives a temporary synthetic one and deletes it afterwards. It prints the output folder and exits 1 if any page logs a console error.
## Scripts

| Script | Purpose |
| --- | --- |
| `pnpm dev` | Next.js dev server |
| `pnpm build` | Production build |
| `pnpm monaco:copy` | Copy Monaco assets to `public/monaco` |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm lint` | ESLint |
| `pnpm test` | Vitest |
| `pnpm db:push` | Push the Drizzle schema to Postgres |
| `pnpm db:seed` | Replace all rows with the three published challenges |
| `pnpm verify:seed` | Run reference solutions and bug templates locally, without the database |
| `pnpm score:session <id>` | Score or recompute one closed session (`--force` recomputes) |
| `pnpm score:prompt <slug> <lang> "<prompt>"` | Print the Prompt Quality heuristic points for one prompt |
| `pnpm seed:candidates` | Recreate the five synthetic candidates through the real engine |
| `pnpm shots` | Screenshots of every screen into `.screenshots/` |
| `pnpm db:studio` | Drizzle Studio |

Postgres listens on port 5432 (`verdict` / `verdict`, database `verdict`). Piston listens on port 2000. If another Postgres already owns port 5432, create that role and database there and run `pnpm db:push` directly. `docker compose up` needs port 5432 free for its Postgres service.
