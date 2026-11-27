# Scoring

A Scorecard is 100 points over four components. Every point has a criterion and a piece of evidence that names a number or a test. Scoring is pure: `computeScorecard(input, grader)` in `lib/scoring/index.ts` reads a `ScoringInput` (built by `load.ts`) and never touches the database. Integer points, rounded half up at criterion level, then summed. Wiring is in [ARCHITECTURE.md](ARCHITECTURE.md#scoring).

| Component | Max | Criteria |
| --- | --- | --- |
| Prompt Quality | 40 | 4 heuristic x 5, 4 rubric x 5 |
| Prompt Improvement | 10 | Trajectory 5, Prompt evolution 5 |
| Test Cases | 30 | Public 10, Hidden 20 |
| Debug Test Cases | 20 | Regression fixed 10, Full suite 6, Localization and efficiency 4 |

Token efficiency is reported next to the score and is not part of the 100.

## Windows

Runs store the `phase` they ran in. The **generation window** is runs in `generating` or `tests_passing`. The **debug window** is runs in `debugging`. The injection baseline run (`isInjectionBaseline`) is never in either. Run numbers follow the history (every finished run, baseline included).

## Test Cases (30)

Best run in the generation window by weighted score (latest on ties). No run: 0, "No test runs before submission." Public 10: `10 x passed / total` public tests. Hidden 20: weight passed over weight total, scaled to 20.

- "Passed 3 of 3 public tests on run 2."
- "Passed 4 of 5 hidden tests (weight 9 of 11) on run 2: failed long_sequence_interleaved."

## Debug Test Cases (20)

No injection: 0 on every criterion, "Debugging phase not attempted (submitted from the generation phase)." and `meta.debugAttempted = false`. Otherwise F is the set of tests failing in the baseline and D the latest run in the debug window. With no debug run, D is the baseline, so everything scores 0 ("No test runs after the defect was introduced.").

- **Regression fixed (10):** `10 x |F passing in D| / |F|`, listing fixed and still-failing names.
- **Full suite (6):** 6 when D passes every test, else 0. "Final debug run passed 6 of 8."
- **Localization and efficiency (4):** 2 when a debug prompt matches a localization keyword at a word start (the evidence quotes the keyword and the prompt number), or when the defect was resolved without any debug prompt ("Fixed manually without prompting"). Plus 2 for 3 or fewer debug prompts, 1 for 4 to 5, 0 for 6 or more, with the counts and the seconds since injection.

## Prompt Quality (40)

No prompts: one criterion, 0 of 40, "No prompts sent; solution written manually."

**Heuristic half (20).** Each prompt is scored on four 0-5 signals; each criterion is the average across prompts, rounded.

| Signal | Points |
| --- | --- |
| Specificity | names the function +2, a language or return type +1, the output shape +2 |
| Constraints and edge cases | distinct terms from the shared list and the challenge's own edge-case terms: 0 gives 0, 1 gives 2, 2 gives 3, 3 gives 4, 4 or more gives 5 |
| Examples and test references | a public test name +3, an input-to-output example +2 |
| Conciseness | 40 to 400 tokens 5, 400 to 800 3, under 40 2, over 800 1; minus 2 when 60% or more of the text is the problem statement pasted in, minus 2 when Jaccard similarity to an earlier prompt is over 0.9; floor 0 |

While the session is in `debugging`, Specificity measures locating the defect instead: naming a failing public test or quoting a line of the code at that moment +3, naming the suspected area (a code identifier, or a localization keyword of the injected defect) +2. Generation-window prompts keep the table above. This moved one fixture: `oneShotExpert` now totals 92 (Prompt Quality 32, down from 34), because its debugging prompt names the area but no failing test or code line. `pnpm score:prompt <slug> <language> "<prompt>" [--phase debugging]` scores one prompt without touching the database.

A pasted statement scores only on its novel text. Evidence: "Average 3.5/5 across 4 prompts. Prompt 1 did not name the function; prompts 2-4 did."

**Rubric half (20).** `gradePrompts` (`lib/scoring/grader.ts`) returns clarity, completeness, actionability, and context efficiency, 0-5 each, with a rationale, from `generateObject` (strict Zod, temperature 0). The system prompt carries the statement, the ordered prompts with the pass count after each, and the rubric definitions. It falls back to `heuristicGrader` when `MOCK_AI` or the mock provider is on, the key is missing, the call errors, or 20 s pass: clarity from Specificity, completeness from Constraints, actionability from Examples, context efficiency from Conciseness. The scorecard then shows `graderMode = heuristic_fallback`, a "Heuristic grading" badge, and evidence starting "Heuristic grader: ".

## Prompt Improvement (10)

Pairs each generation-window prompt with the best run between it and the next prompt.

- **One-shot rule:** the first prompt already passes everything: 10, "First prompt achieved 8/8; no refinement required."
- **One prompt that did not pass:** 0.
- **Trajectory (5):** strictly improving 5, improving with one plateau 4, improving with a regression 3, flat 1, declining 0. "Pass count by turn: 2 -> 5 -> 8."
- **Prompt evolution (5):** each revision is repeated (Jaccard over 0.9), refined (0.2 to 0.9), or restarted (under 0.2). A revision counts as using feedback when it names a failing test or an error fragment from the run before it; citing feedback beats the restart class. Score `round(5 x (refined with feedback + 0.5 x refined without) / revisions)`, capped at 5. "2 of 3 revisions incorporated failing-test feedback; 1 revision repeated the previous prompt."

## Weights

Components are computed at 40, 10, 30, and 20, then scaled to the challenge's `rubricWeights`: `score = round(raw / default max x weight)`. Stored components carry `max = weight`; criteria are apportioned (largest remainder, each capped at its own scaled max) so they still add up. Raw values stay in `meta.rawScores`. Weights that do not sum to 100 fall back to the defaults and set `meta.warning`.

## Token efficiency

From billable ledger rows only (`billable_to_candidate`): tokens used against the budget, prompt-side tokens saved, net savings (gross prompt-side savings minus the summarizer overhead; see `docs/TOKENS.md`), savings percent (`savedNet / (prompt tokens used + savedNet)`, never below 0), optimizer overhead, cached prompt tokens, estimated cost, prompts, average per prompt, the per-turn raw and sent counts, how often each technique applied, and the hints shown and accepted. The badge is lean under 40% of budget, balanced under 75%, heavy above. Grading calls are excluded.

## Fixtures

`lib/scoring/__fixtures__/` holds six sessions built on the LRU challenge, scored with the heuristic grader. `index.test.ts` pins every total and component.

| Fixture | PQ 40 | PI 10 | TC 30 | DTC 20 | Total |
| --- | --- | --- | --- | --- | --- |
| oneShotExpert | 34 | 10 | 30 | 20 | 94 |
| steadyImprover | 20 | 9 | 30 | 20 | 79 |
| neverDebugged | 40 | 10 | 30 | 0 | 80 |
| copyPaster | 0 | 1 | 15 | 0 | 16 |
| unresolvedDebugger | 12 | 10 | 30 | 7 | 59 |
| manualCoder | 0 | 0 | 30 | 20 | 50 |

steadyImprover under 30/20/30/20 weights scores 15, 18, 30, 20 for a total of 83.

## Evidence rule

Every evidence string holds a concrete number or name. "Good job" and "Could be improved" are not allowed, and a spec asserts at least one digit in every criterion.
