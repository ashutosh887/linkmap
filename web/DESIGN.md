# LinkMap design tokens

A screening memo for a compliance analyst: a cool light canvas, dark ink, one ultramarine primary and a yellow marker. Colour carries meaning. Ultramarine marks the primary action, yellow marks the 25% to 50% zone, and red, amber and green are reserved for verdicts.

The theme is shadcn base-nova. Components use the semantic tokens (`background`, `foreground`, `primary`, `muted`, `border`, `ring`, `destructive`) and never raw hex values.

## Colour

| Token | Hex | Use |
|---|---|---|
| `background` | `#f5f6fa` | Cool light canvas |
| `foreground` (ink) | `#15143a` | Body text and headings |
| `primary` | `#3a2fd6` | Primary buttons, focus ring, the stake-bar fill and the active nav item only |
| `marker` | `#ffe14a` | The 25% to 50% threshold zone on the interval bar (`StakeBar`) |
| `danger` | `#c42b1c` | Blocked, owned or controlled, listed parties |
| `caution` | `#8a4b00` | Possible, divestment to review, register flags |
| `success` | `#17683f` | Not blocked, not owned or controlled |

Danger, caution and success are reserved for verdicts. Nothing decorative uses them.

Owner bands at the 25% threshold are not verdicts. A stake band that crosses 25% sits in the marker zone of `StakeBar`; red means a sanctions block or a listed party, and nothing else.

## Type

- One family: Bricolage Grotesque (variable) for headings, body, interface and figures. The width axis is set once on the root (`wdth` 100) and never overridden. Headings are weight 600 with tracking no tighter than -0.02em.
- One scale: 12, 14, 16, 20, 28 and 44 to 56 px. 12px (`text-xs`) is the floor and nothing that carries meaning is smaller than 14px.
- JetBrains Mono (variable) for Cypher, code blocks and company numbers.
- Figures use tabular numerals so stake bands line up in tables.
- Sentence case. No all-caps labels and no eyebrow text above headings.

## Shape

- One radius, `0.625rem` (`--radius`), scaled by the shadcn radius tokens. The stake bar and graph nodes are square-ended instruments.
- No gradients and no shadows. Elevation comes from borders.

## Links, selection and badges

- Ordinary links (`.link`) are foreground text with a `primary/40` underline. File paths use `.path` (mono, 12px, underline on hover).
- Selected and active states are neutral: `bg-muted` plus a 2px foreground rule on the left (`.selected-rule`). Never lavender.
- Badges are `outline` only. Verdicts use `Stamp` (blocked, possible, clear, neutral), each with an icon. There are no decorative coloured chips.
- `StakeBar` is 8px high with strong 25 and 50 ticks. Show one `StakeScale` per group of bars, not one per bar.

## Layout

- Landing: hero question and search, a real mini-memo (Robinbest Limited, 02873779) whose two verdict stamps are its largest elements, the problem with measured numbers, "Companies to try" as six clickable rows, three ways to try it, and where the database is. No feature grid and no coloured CTA band.
- Footer: one row with the wordmark, the disclaimer once, and a few links. Licences live at `/how-it-works#sources`.
- Memo (`/screen/:number`): summary column with both verdicts and key numbers, then the detail: owners, ownership graph, designation date, flags, control paths, Cypher.
- `/portfolio`, `/what-if`, `/how-it-works` and `/results` share one page header and a section index on desktop.

## Accessibility

- Visible `ring` focus on every control.
- Graph owners are buttons whose labels read the share and any listing. The canvas pans with the arrow keys and zooms with plus, minus and zero.
- Verdicts never rely on colour alone: each carries its word.
