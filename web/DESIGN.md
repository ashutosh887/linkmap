# LinkMap design system

A screening memo for compliance analysts. It should read like a register extract set in a product: flat canvas, dark ink, hairline borders, one blue accent, and red, amber and green kept for verdicts. The reference study is in `results/design_study/` (YC, Linear, Stripe, Vercel, Ramp, Mercury, OpenSanctions, Sayari).

Every rule below is a hard rule. If a page needs something the system lacks, add it here and to the shared layer first.

## Tokens (`src/index.css`)

| Role | Token | Value |
|---|---|---|
| Canvas | `background` | `#fafaf8` |
| Surface (cards, bands) | `card` | `#ffffff` |
| Inset (code, table heads, hover) | `subtle` / `muted` | `#f4f4f6` |
| Ink | `foreground` | `#14142b` |
| Secondary text | `muted-foreground` | `#55566e` |
| Hairline | `border` | `#e4e4e9` |
| Hairline on hover | `border-strong` | `#cdced8` |
| The one accent | `primary` | `#3a2fd6`: brand mark, eyebrow, links' underline, focus ring, stake-bar fill. Never a fill for buttons or large areas. |
| Verdicts only | `danger` `caution` `success` (+ `-soft`) | blocked, possible or divestment, not blocked |
| Stake bar track | `foreground` at 7% | the 50 to 100% zone, with a thin 25% tick and a stronger 50% tick. No other colour on the bar. |

## Type

- Geist for everything, Geist Mono for Cypher, commands, paths and company numbers. Tabular figures (`num`) on every number.
- Scale, desktop / mobile: display 56 / 40 (`text-display`, landing h1 only); page h1 48 / 36; section h2 40 / 30 (`text-title`); h3 20 (`text-heading`); lead 19 (`text-lead`); body 16; small 14; caption 12 (mono labels only). Nothing that carries meaning under 14.
- Weight 600 for headings, 500 for labels, 400 for body. Tracking -0.035em display, -0.028em h2, -0.012em h3.
- Measure: body and lead at most 64ch; h1 at most 22ch, landing h1 at most 15ch and under 12 words.
- Sentence case, no all-caps except INCOMPLETE. Headlines state a fact with a number or a name. No "Unlock", "Seamless", "Powerful".

## Space, shape, depth

- 4 px base. Sections `py-16 sm:py-24` (`Section`). Container `max-w-6xl px-4 sm:px-6` (`CONTAINER`). Header to content 48 px; inside cards 20 to 24 px.
- Radii: 4 px pills, 6 px buttons and inputs, 8 px cards, code and callouts. 12 px is the maximum (`rounded-2xl` and `rounded-3xl` resolve to 12).
- Borders, not shadows. `shadow-soft` is the only shadow, for floating things: popovers, the hero memo, the search box.
- Flat canvas. No grid, no blobs, no colour gradients, no glow. Alternate a section onto `card` with `Section band` to separate it.

## Primitives (`src/components/`)

- `Section`, `SectionHeader` (eyebrow, h2, lede, action on the right), `Eyebrow`, `CONTAINER` in `Section.tsx`.
- `PageHeader` (eyebrow, h1, lede, actions): every page except landing and memo.
- `Stat` and `StatGrid`: number, label, source file. Every figure carries its `results/` file.
- `Pill` (`neutral`, `blocked`, `possible`, `clear`; `sm` or `md`) for labels. `Stamp` for a verdict: icon plus word, never colour alone. `FilterPill` with `count` for toggles. No other badge exists; at most two pills in a row of content.
- `Button` (`ui/button`): `default` ink, `outline`, `ghost`, `link`. One ink button per view.
- `Card` (`ui/card`): white, hairline, 8 px, no shadow.
- `Callout` (`note`, `caution`, `danger`) for notices. `CodeBlock` (optional `title` bar) for commands: light, bordered, copy button.
- Header: wordmark, six text links (active is ink with a 1 px underline), GitHub ghost and one ink "Screen a company". Footer: wordmark, disclaimer, four columns, snapshot line.

## Motion

- Hover and focus: colour only, 150 ms.
- `enter`: 480 ms fade and 6 px rise, page headers and the hero only. `reveal`: 8 px rise on scroll, transform only, so content is never hidden before it animates.
- Purposeful only: the stake bar fills (`fill-x`), a verdict stamp inks in, and once on the landing the hero chain draws node by node (`enter` on each node, `draw-y` on each link line, about 2.1 s in all). No loops, no drift, no parallax.
- `prefers-reduced-motion: reduce` removes all of it.

## Never

Gradient blobs or glows, emoji or decorative icon tiles, three identical feature cards with an icon each, centred body text, pill rows used as decoration, more than one accent, coloured section kickers in caps, vague headlines, animated backgrounds, rounded-3xl cards, shadows on cards.

## Accessibility

Visible focus ring on every control; every standalone target at least 44 px; verdicts carry a word and an icon; axe 0 on every route at 390 and 1280 (`node scripts/ui_audit.mjs`).
