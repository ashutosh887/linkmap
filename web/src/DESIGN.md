# LinkMap design system

Direction: an editorial dossier. Warm paper, near-black ink, one teal accent, hairline rules instead of shadows, serif headings, tabular numbers. Token names are stable; change values only in `src/index.css`.

## Palette (CSS variables, Tailwind names)

| Token | Value | Use |
| --- | --- | --- |
| `paper` / `background` | #f5f2ea | page |
| `sheet` / `card` | #fbfaf6 | raised surfaces, inputs, code |
| `ink` / `foreground` | #161d1c | text |
| `ink-soft` / `muted-foreground` | #4b5654 | secondary text |
| `rule` / `border` | #d6d1c3 | hairlines (1px only) |
| `input` | #8f8b7d | input borders |
| `teal` / `primary` | #0f4f4c | the one accent: links, primary button, owner chain lines |
| `teal-mid` / `ring` | #2a7771 | focus ring |
| `teal-deep` | #0c2b2a | button hover, wordmark, dark text on light |
| `stamp` + `stamp-tint` | #9a2a1f | verdict: blocked, error |
| `review` + `review-tint` | #7a4a00 | verdict: possible, to review |
| `clear` + `clear-tint` | #25603f | verdict: not blocked |

Stamp, review and clear are verdict colours only. Do not use them for decoration. No gradients, no shadows, no dark blocks.

## Type

Fonts are self-hosted with fontsource: Source Serif 4 Variable (headings, figures), Public Sans Variable (UI and body), JetBrains Mono Variable (company numbers, Cypher, commands).

| Role | Classes |
| --- | --- |
| Display (landing hero only) | `display text-4xl sm:text-5xl lg:text-[3.5rem]` |
| h1 (page title) | `font-heading text-4xl font-medium` |
| h2 (section) | `font-heading text-2xl sm:text-3xl font-medium` |
| h3 | `font-heading text-xl font-semibold` |
| Body | default, 16px / 26px |
| Small | `text-sm` (14px) |
| Eyebrow label | `eyebrow` (12px, caps, tracked) |
| Big number | `figure-number text-4xl sm:text-5xl` |
| Any number in a column or sentence | `num` (tabular lining numerals) |
| Company number, Cypher, command | `font-mono text-[0.8125rem]` |

Body measure: `prose-measure` (62ch). Links in prose: `link` class (teal, hairline underline, 4px offset).

## Spacing and shape

- Scale is 4 and 8 only: `gap-2 gap-4 gap-6 gap-8 gap-12 gap-16`, `p-4 p-6 p-8`. Sections use `py-12 sm:py-16`; page gutter `px-4 sm:px-6`; content width `max-w-6xl`.
- One radius: 2px. Every `--radius-*` token resolves to 2px, so `rounded-md` and `rounded-lg` are the same. Never `rounded-full` on boxes. No rotation, skew or scale on anything.
- Borders are 1px `border-rule`. Hierarchy comes from ruled sections (`border-t border-rule`), not from cards. A card (`bg-sheet border border-rule`) is for one self-contained document only, such as the dossier.
- Tap targets are at least 44px: Button `default` is 44, `lg` 48, `icon` 44, `sm` 40 (use only inside dense toolbars with `className="h-11"` on touch pages). Inline links in lists get `min-h-11`.

## Components (shadcn, base-nova, themed by the variables above)

- `Button`: `default` for the one primary action per view, `outline` for secondary, `ghost` for toolbar actions. Do not hand-build buttons; use `buttonVariants` for links.
- `Input`: 44px, sheet background, `input` border.
- `Tabs` with `variant="line"` for alternative views of the same content.
- `Table`, `Accordion`, `Alert`, `Dialog`, `Sheet`, `Tooltip`, `Command` as shipped.
- `Badge`: one small label per item at most. Do not repeat a chip on every row.
- `Stamp` (`components/Stamp.tsx`): verdict label. Square, hairline, flat. `tone` is blocked, possible, clear or neutral.
- `CodeBlock`: sheet background, hairline, mono.
- `Separator`: use instead of a styled `hr`.

## Memo page

- One h1 per page. On `/screen/:number` the h1 is the visually hidden "Screen a company"; the company name is the h2 at the top of the summary column.
- Summary column (`SummaryPanel`): a ruled definition list. Company, number, status line, the two rulings as `dt`/`dd` rows in their verdict colour, the key counts, then the download. No cards, no stamps.
- Section index (`SectionNav`): sticky list in the left column on desktop, a sticky native select under the header on mobile. Its sections are Ruling, Ownership graph, Owners, Control paths, Loops, One designation away and Cypher console.
- Every memo section uses `MemoSection`: a 1px ink rule on top, a serif h3, an optional `text-sm` lede.
- The ruling is two ruled cells side by side. A 3px top bar carries the verdict colour.
- An INCOMPLETE memo never shows green. A clean result is worded "Not blocked in what the screen could see" and shown in `review` amber, with a one-line caveat. Green (`clear`) is only for a complete, clean memo. Red stays for blocked.
- Tables and lists use hairlines (`border-y border-rule`, `divide-rule`). Verdicts and listings in tables are coloured words, not chips.
- Cypher text uses `CodeBlock`.

## Motion

Only opacity and 4px translate, 240ms or less. Everything is switched off under `prefers-reduced-motion` by the global rule in `index.css`. The busy bar in Screen is the only looping animation.

## Page skeleton

Eyebrow, h1, one sentence of lede, then ruled sections. Source and script links sit under each number as a `text-sm` mono link. No more than one primary button per screen.
