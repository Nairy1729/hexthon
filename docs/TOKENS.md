# Token optimization

Every generate request is built from the same inputs twice: once as the naive request (system prompt, every earlier prompt and full reply, the full current code, the latest run summary, the new prompt) and once with the enabled techniques applied. Both are measured with js-tiktoken over exactly the messages that would be sent, so the saving is a measurement, not a guess. Code: `lib/tokens/context/build.ts` (`buildContext`), techniques in `lib/tokens/techniques/`.

With every technique off, the sent messages equal the naive messages exactly, so `promptTokens == rawTokensEstimated` and `savedTokens == 0`.

## Techniques

Applied in this order. Enabled by `TOKEN_TECHNIQUES` (a comma list; unset means all four). Only the admin persona can override them per request.

### 1. `stable_prefix`

The system prompt is byte-identical on every request, so the provider can cache it. The request carries a cache marker on the system message. It does not shrink the prompt; it shows up as `cachedTokens` and a lower cost. It is recorded as applied only when caching can happen: Anthropic and the mock always, OpenAI only when the system message is at least 1,024 tokens (otherwise a `cache_not_eligible` note). Per-turn facts live in the context block of the last user message, never in the system prompt.

### 2. `code_elision`

Earlier assistant replies repeat code that the editor already holds.

```
before  Assistant: Here is the cache. <python code block, 45 lines>
after   Assistant: Here is the cache. [code omitted — current code is provided below]
```

Explanations are clipped at 240 characters. The current code travels once, in the `[Editor context]` block.

### 3. `rolling_summary`

Once more than 3 turns precede the new prompt, turns older than the last 2 are replaced by one structured summary message (`Session summary (turns 0-2): Goal; Decisions; Open failures; Constraints`). The stored summary (`sessions.contextSummary`) is reused until it lags by 2 turns, so a summary is written at most once per 2 turns. The summary is skipped when it is not smaller than the turns it replaces. The summarizer is the model for real providers and an extractive pass for the mock; a failure or an 8 s timeout falls back to the extractive summary.

### 4. `diff_context`

When the editor changed little since the last request, the code block carries only the changed hunks (3 lines of context) instead of the whole file.

```
before  [Editor context] Current code in the editor: ...full 60-line file...
after   [Editor context] Changes since the code last sent (unified diff): <diff block, 2 hunks, 14 lines>
```

Falls back to the full code when more than 60% of the diff lines are changed lines, when the diff is not smaller, or when nothing changed (one short note). Known trade-off: with `code_elision` on, the model sees the previous code only as a diff; the elision note says the current code is provided below, and the mock reads the real code server-side. Turn `diff_context` off to compare.

## Ledger contract

One `token_ledger` row per request, in the same transaction as the PromptTurn and `sessions.tokensUsed`.

| Field | Meaning |
| --- | --- |
| `rawTokensEstimated` | prompt-side tokens of the naive request |
| `promptTokens` | prompt-side tokens actually sent (includes cached) |
| `completionTokens` | output tokens |
| `actualTokens` | `promptTokens + completionTokens`, the billed total |
| `savedTokens` | `max(0, rawTokensEstimated - promptTokens)` |
| `cachedTokens` | the part of `promptTokens` served from the prefix cache; billed at the cached rate |
| `techniques` | the techniques that applied to this request |

Savings are always prompt-side. `summarize` rows are non-billable optimizer overhead: they never change `tokensUsed` and are subtracted from the savings.

```
savedGross = sum(savedTokens) over billable rows
savedNet   = savedGross - sum(actualTokens of summarize rows)
savingsPct = max(0, savedNet / (promptSide + savedNet)) x 100
```

`TokenEfficiency.saved` on the scorecard is `savedNet`. Grading rows (`requestType = grade`) are excluded everywhere. Cost uses list prices (`lib/ai/pricing.ts`, with a cached-input rate); the mock bills at gpt-4o-mini rates. The UI labels cost "estimated".

## Budget warnings

At 50%, 75%, and 90% of `tokenBudget` the workspace shows one inline, dismissible alert per threshold. The Server Action `markBudgetWarning` appends the threshold to `sessions.budgetWarningsSent` and writes a `budget_warning` IntegrityEvent (`{ threshold, tokensUsed, tokenBudget }`) in one transaction, and only if usage really is at or past the threshold. A threshold is therefore shown once, even across reloads and tabs.

## Pace

Needs at least 2 billable turns and 120 s elapsed.

```
tokensPerMin = used / elapsedMin
projected    = used + tokensPerMin x remainingMin
willExhaust  = projected > budget
minutesUntilExhaust = (budget - used) / tokensPerMin
```

The meter shows "At this pace the budget runs out in ~9 min; 22 min remain." only when `willExhaust`.

## Pre-send hints

`analyzePrompt` (`lib/tokens/hints.ts`) runs in the browser, 400 ms after the last keystroke. At most 3 hints, `warn` first.

| Code | Fires when | Fix |
| --- | --- | --- |
| `statement_repeat` | 40% or more of the prompt repeats the problem statement (8-word runs) | Trim removes the repeated text |
| `code_paste` | 5 or more lines match the editor | Trim removes the pasted code |
| `near_duplicate` | Jaccard similarity to an earlier prompt over 0.9 | none |
| `vague` | under 25 tokens with no edge-case term, test name, or failing test | none |
| `oversized` | over 600 tokens | none |

Trim replaces the text and records a `hint_accepted` IntegrityEvent (`{ code, tokensTrimmed }`). The hints shown and accepted are stored in `prompt_turns.hintsShown` and counted on the scorecard. The estimate line comes from `GET /api/sessions/[id]/context-estimate?promptTokens=N`, a dry run of `buildContext` with no writes and no summarizer call.

## Where it shows

- Workspace: `TokenMeter` (bar with ticks at 50, 75, 90; sparkline of the last 12 turns with the raw request as a dashed overlay; savings popover) and the compact mirror in the session bar. The admin also sees an Optimizer popover with one switch per technique; the flags are sent with each generate request and ignored for other personas.
- Scorecards (both audiences): per-turn raw against sent, technique counts, net savings, overhead, cached tokens, estimated cost, badge, hints shown and accepted. Evaluators also get a per-turn context breakdown (system, summary, history, code, prompt). None of it is part of the 100 points.
