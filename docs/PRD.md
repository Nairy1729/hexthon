# Verdict

Verdict measures how well developers build software WITH an AI assistant and how efficiently they use tokens. Candidates prompt an integrated AI assistant to generate code, run predefined tests, refine prompts until tests pass, then debug an intentionally injected bug. Performance is scored out of 100 with explainable evidence: Prompt Quality (40), Prompt Improvement (10), Test Cases (30), Debug Test Cases (20). A token optimization engine tracks per-request and per-candidate usage, reduces repeated context (stable system instructions, rolling summaries, diff-only code context), and a live candidate-facing token meter shows remaining budget, usage trend, warnings at 50/75/90%, and prompt-efficiency hints. Three personas: Admin (configures challenges, languages, tests, time limits, rubrics, token budgets, bug catalog), Candidate (timed workspace with AI chat, editor, test execution, revision history), Evaluator (reviews explainable scorecards with token analytics, exports to Excel).

## Scope

Supported languages are Python and JavaScript only. No real auth: a cookie-based persona switcher. No Redis/queues infra: in-process queue. Code execution via self-hosted Piston in Docker. AI via Vercel AI SDK with OpenAI and Anthropic providers and a MOCK_AI mode.

## Personas

- Admin configures challenges, languages, tests, time limits, rubrics, token budgets, and the bug catalog.
- Candidate works in a timed workspace with AI chat, an editor, test execution, and revision history.
- Evaluator reviews explainable scorecards with token analytics and exports them to Excel.

## Scoring

A scorecard totals 100 points:

| Component | Max |
| --- | --- |
| Prompt Quality | 40 |
| Prompt Improvement | 10 |
| Test Cases | 30 |
| Debug Test Cases | 20 |

Each component lists criteria with points, a max, and a written evidence string.

## Token meter

The candidate sees remaining budget, a usage trend, warnings at 50%, 75%, and 90% of budget, and prompt-efficiency hints. Every model call records the naive full-history estimate, the tokens actually sent, the techniques that reduced context, and the savings.

## Session

A candidate generates code until public and hidden tests pass, receives one deterministically injected bug in that passing code, debugs until the suite passes again, and submits before the deadline. An expired timer ends the session without a manual submit.
