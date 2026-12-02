# LinkMap design tokens

The site is a compliance analyst's case file, not a SaaS dashboard. The look borrows from a registry search room: cool paper, deep ledger teal, and a rubber stamp for the ruling. One element is loud, the verdict stamp. Everything around it is quiet.

## Colour

| Token | Hex | Use |
|---|---|---|
| `paper` | `#eef1ee` | Page background, a cool grey-green paper |
| `sheet` | `#fafbfa` | Cards, tables, the memo sheet |
| `ink` | `#14262a` | Body text |
| `ink-soft` | `#3d5256` | Secondary text, 7.6:1 on `sheet` |
| `rule` | `#c3cec8` | Hairlines and borders |
| `teal` (primary) | `#0e5a5a` | Buttons, links, highlighted ownership chains |
| `teal-mid` | `#2f8a85` | Focus ring, active nav underline |
| `teal-deep` | `#0b2d30` | Footer, code blocks, the screened company node |
| `stamp` / `stamp-tint` | `#a3261c` / `#f7e4e0` | Blocked, owned or controlled, listed parties |
| `review` / `review-tint` | `#865000` / `#f5e9cf` | Possible, divestment to review, register flags |
| `clear` / `clear-tint` | `#2a6844` / `#dfeee4` | Not blocked, not owned or controlled |

Red, amber and green are reserved for rulings. Nothing decorative uses them.

Owner verdicts at the 25% threshold are not rulings. `confirmed` uses `teal` on `accent`; `possible` uses `review` on `review-tint`; `below 25%` is neutral. Red means a sanctions block or a listed party, and nothing else.

## Type

- Headings and figures: Source Serif 4 (variable, optical size). A records-office serif, set at 600.
- Body and interface: Public Sans (variable). The US government's own typeface, plain and legible at small sizes.
- Code and Cypher: the system monospace, only inside code blocks.
- Figures use tabular lining numerals (`.num`) so stake bands line up in tables.
- Scale: 14 / 16 / 18 / 20 / 24 / 30 / 36 / 48 px. Body line height 1.55. Measure under 70 characters (`.prose-measure`).
- Sentence case everywhere. No all-caps labels, no eyebrow text above headings.

## Shape and texture

- Radii are small and vary by role: 2 px on chips and stamps, 4 px on cards, 29 px (a pill) only for person nodes in the graph, so people and companies read apart at a glance.
- The survey grid (`.survey-grid`, 40 px teal lines at 9%) appears behind the hero, page headers and the ownership graph: the graph sits on the grid it was drawn on.
- No gradients and no soft drop shadows. The hero memo has one hard offset shadow, like a sheet on a desk.

## The stamp

`Stamp` renders a ruling as an inked stamp: a 2 px border, an inner hairline, a 1.5 degree tilt and the ruling colour. It lands with one 380 ms scale-down when a memo opens. That is the only motion that is not a response to the user, and it is off under `prefers-reduced-motion`.

## Layout

- Max width 72 rem. Content is left-aligned.
- Landing: hero question and search on the left, a real mini-memo (Robinbest Limited, 02873779, rendered from `content/hero-case.ts`) on the right, linking to its full memo; then the problem with its measured numbers, what the memo tells you, six real companies, try it three ways, where the database is.
- Memo (dossier): a sticky summary column on the left on desktop (company, both stamps, key numbers, download, section index) and the detail on the right. On mobile the summary stacks above the detail.
- How it works and Results use a page header on the survey grid, then a sticky section index on desktop.

## Accessibility

- Visible 2 px `teal-mid` focus ring on every control.
- Graph: owners are buttons with labels that read the share and any listing; the canvas pans with arrow keys and zooms with plus, minus and zero.
- Rulings never rely on colour alone: each carries its word.
