# Design system: Ledger

Verdict reads like a ledger or a court record: warm paper, dark ink, one blue accent, hairline rules, and numbers set in a monospaced face. Colors are defined once, in `app/globals.css`, and mirrored in `lib/design/tokens.ts` for Monaco (a test keeps the two equal). `pnpm check:design` fails the build on a hex color, a Tailwind palette class, `rounded-xl` and up, `shadow-md` and up, a gradient, backdrop blur, or an emoji in `app/` and `components/`.

## Type

| Use | Face | Size |
| --- | --- | --- |
| Interface | Geist Sans (`geist/font/sans`, local) | 14px, line-height 1.5 |
| Reading text (scorecard evidence, statements) | Geist Sans | 15px, 640px maximum measure (`.ledger-reading`) |
| Every number, timestamp, token count, test name, ID, code, table figure | Geist Mono (`font-mono`) | tabular figures |

No Google Fonts. At most three text sizes on a screen.

## Color

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `background` | #F7F6F2 | #0F0F0E | page |
| `card` (surface) | #FFFFFF | #171716 | cards, popovers, editor |
| `border` | #E4E2DC | #2A2A28 | every 1px rule |
| `foreground` (ink) | #111110 | #ECEBE6 | text |
| `muted-foreground` | #5F5E5A | #9C9B95 | secondary text |
| `primary` / `info` (accent) | #1F4E79 | #7FB2E5 | primary actions, focus rings, links, the prompt dot in timelines |
| `pass` | #1B7F4E | #5BC48A | passing tests, scores of 75 and up |
| `warn` | #B7791F | #E2B04A | partial results, 50 to 74, budget warnings |
| `fail` | #B42318 | #F0675E | failing tests, scores under 50, destructive actions |

No other hues. `secondary`, `muted` and `accent` (hover surface) are neutrals. Charts use the accent, ink-muted and the three semantics. In the scatter, the three challenges differ by shape first (circle, square, triangle), then by fill (accent, pass, warn).

## Shape and depth

- Radius: 6px on controls, 8px on cards and dialogs (`rounded-card`), 0 on tables and the editor.
- 1px borders everywhere. No shadows. A sticky header carries a 1px bottom border (`.ledger-sticky`).
- No gradients, blur, glass or translucent overlays. A dialog backdrop is ink at 40%.
- No icon-in-circle decorations, illustrations or emoji.

## Density

- Dashboard table rows are 36px. Workspace panes pad 12px. Scorecard evidence is 15px.
- Spacing follows an 8pt grid.

## Motion

- Hover and press: 120ms ease-out. Panels open in 180ms.
- The only decorative motion is the score ring filling once (600ms) and the replay scrubber.
- `prefers-reduced-motion` turns both off.

## Copy

Sentence case. No exclamation marks, no "Oops", no "Awesome". Concrete numbers ("3 of 8 hidden tests failed"). Buttons start with a verb ("Run tests", "Export .xlsx").

## Where it is applied

- shadcn variables in `app/globals.css` drive button, badge, card, table, tabs, dialog, sheet and popover.
- Monaco: themes `verdict-light` and `verdict-dark` (`lib/design/monaco.ts`) cover the editor and the DiffEditor (additions pass-tinted, removals fail-tinted).
- Recharts: series use `var(--chart-1..5)`; ticks are Geist Mono at 11px.
- `PhasePill`, `DefectBanner`, `ResultsPanel`, `TokenMeter` and the score ring use only `pass`, `warn`, `fail`, `info` and neutrals.
- Print: `@media print` rules in `app/globals.css` switch to A4, 12pt, mono tables, and a bordered number for the ring.
