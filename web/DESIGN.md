# LinkMap design tokens

A screening memo for a compliance analyst, presented like a product: a warm white canvas, dark ink, one ultramarine primary and a yellow marker, with a fine grid and an ownership graph drawn in thin lines behind the hero. Colour carries meaning. Ultramarine marks the primary action and brand labels, yellow marks the 25% to 50% zone, and red, amber and green are reserved for verdicts and listed parties.

The theme is shadcn base-nova. Components use the semantic tokens in `src/index.css` and never raw hex values.

## Colour

| Token | Hex | Use |
|---|---|---|
| `background` | `#fafaf8` | Warm white canvas |
| `card` | `#ffffff` | Cards, alternating bands, the trust row |
| `foreground` (ink) | `#14142b` | Body text, headings, active filter pills |
| `muted` | `#f0f0f3` | Code, table heads, the memo card header |
| `muted-foreground` | `#55566e` | Secondary text, 6.8:1 on the canvas |
| `border` | `#e3e3ea` | Every rule and card edge |
| `primary` | `#3a2fd6` | Primary buttons, focus ring, stake-bar fill, section kickers |
| `accent` / `accent-foreground` | `#eeedfb` / `#2a21a8` | The brand pill only |
| `marker` | `#ffe14a` | The 25% to 50% zone on `StakeBar` |
| `danger` | `#c42b1c` | Blocked, owned or controlled, listed parties |
| `caution` | `#8a4b00` | Possible, divestment to review, register flags, INCOMPLETE |
| `success` | `#17683f` | Not blocked, not owned or controlled |

Danger, caution and success are reserved for verdicts and listed parties. Nothing decorative uses them. All text pairs meet WCAG AA (axe colour-contrast 0, `results/ui_audit_redesign.txt`).

## Type

- One family: Bricolage Grotesque (variable) for headings, body, interface and figures. JetBrains Mono for Cypher, commands, file paths and company numbers.
- Scale: 12, 14, 16, 18, 20, 24, 30, 36, 48, 60 and 66 px (`text-xs` to `text-[4.1rem]` for the landing h1). Nothing that carries meaning is under 14 px.
- Headings weight 600. Tracking -0.02em for h3, -0.025em for h2, -0.035em for the display h1.
- Figures use tabular numerals.
- Sentence case. A section may carry one short kicker line above its h2 in `primary` at 14 px (for example "How it works"). No all-caps.

## Space and shape

- Spacing on a 4 px base. Sections use `py-16 sm:py-24`; content width `max-w-6xl` with `px-4 sm:px-6`.
- Radius `0.75rem` (`--radius`). Cards and grids `rounded-2xl`, the closing panel `rounded-3xl`, inputs `rounded-xl`, pills fully round. The stake bar and graph nodes stay square-ended instruments.
- Elevation: two soft shadows only, `shadow-soft` (search box, hovered case card) and `shadow-float` (the hero memo card). Everything else is borders.
- Gradients: only as masks that fade the grid and graph line art into the canvas (`mask-fade`, `mask-fade-b`). No colour gradients and no blobs.

## Background

- `bg-grid`: 32 px grid of 6% ink lines, faded with a radial mask. Used behind the hero, every `PageHeader` and the closing panel.
- `HeroBackdrop`: an SVG ownership graph (21 square nodes, 33 edges) in 15% ink, drifting 48 px over 48 s, with a few primary nodes pulsing. `aria-hidden`.

## Motion

- `enter`: 720 ms rise on load, staggered with `animation-delay`.
- `reveal`: 640 ms rise when a section scrolls into view (`useReveal` in `src/lib/reveal.ts`, IntersectionObserver).
- Hero memo: the ownership chain draws itself (`draw`, an SVG stroke), each stake bar fills (`fill-x`), then the two verdict stamps appear, about 1.6 s in total.
- `prefers-reduced-motion: reduce` shows the end state at once: durations and delays go to zero, `reveal` is visible, the drift and pulse stop.

## Pills and badges (`src/components/Pill.tsx`)

- `Pill`: status and label pill, 28 px high, round, tones `neutral`, `brand`, `blocked`, `possible`, `clear`, optional dot. Example chips on the landing page and memo cards use it.
- `FilterPill`: a 44 px toggle button with `aria-pressed`; active is ink on canvas. Used by the landing case filter and the portfolio result filter.
- `CountPill`: a 24 px numeric pill, tabular figures, used inside filter pills.
- `Badge` (shadcn) is round as well, so memo tags match. Verdicts use `Stamp` (blocked, possible, clear, neutral), each with an icon and its word, never colour alone.

## Layout

- Landing: hero (brand pill, h1, search, example chips, tour) beside the animated memo; trust row of the real sources and tools; measured-numbers strip, each figure with its results file; three Cypher steps; companies to try with filter pills; six ways to open the store (browser, CLI, Neo4j Browser over Bolt, push and pull, MCP, rolled-back what-if); try it three ways; plain answers; closing search panel.
- Footer: wordmark, disclaimer, and four link columns (Screen, Method, For machines, Source).
- Memo (`/screen/:number`): summary column with both verdicts and key numbers, then the detail.
- `/portfolio`, `/what-if`, `/how-it-works` and `/results` share `PageHeader` (grid backdrop, entrance motion).

## Accessibility

- Visible `ring` focus on every control; every standalone target is at least 44 px.
- Graph owners are buttons whose labels read the share and any listing.
- Verdicts never rely on colour alone.
