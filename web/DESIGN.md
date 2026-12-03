# LinkMap design tokens

A screening memo for a compliance analyst: a cool light canvas, dark ink, one ultramarine primary and a yellow marker. Colour carries meaning. Ultramarine is the action, yellow marks the 25% to 50% zone, and red, amber and green are reserved for verdicts.

The theme is shadcn base-nova. Components use the semantic tokens (`background`, `foreground`, `primary`, `muted`, `border`, `ring`, `destructive`) and never raw hex values.

## Colour

| Token | Hex | Use |
|---|---|---|
| `background` | `#f5f6fa` | Cool light canvas |
| `foreground` (ink) | `#15143a` | Body text and headings |
| `primary` | `#3a2fd6` | Buttons, links, focus ring, the screened company |
| `marker` | `#ffe14a` | The 25% to 50% threshold zone on the interval bar (`StakeBar`) |
| `danger` | `#c42b1c` | Blocked, owned or controlled, listed parties |
| `caution` | `#8a4b00` | Possible, divestment to review, register flags |
| `success` | `#17683f` | Not blocked, not owned or controlled |

Danger, caution and success are reserved for verdicts. Nothing decorative uses them.

Owner bands at the 25% threshold are not verdicts. A stake band that crosses 25% sits in the marker zone of `StakeBar`; red means a sanctions block or a listed party, and nothing else.

## Type

- One family: Bricolage Grotesque (variable) for headings, body, interface and figures.
- JetBrains Mono (variable) for Cypher, code blocks and company numbers.
- Figures use tabular numerals so stake bands line up in tables.
- Sentence case. No all-caps labels and no eyebrow text above headings.

## Shape

- One radius, `0.625rem` (`--radius`), scaled by the shadcn radius tokens.
- No gradients. Elevation comes from borders, not shadows.

## Layout

- Landing: hero question and search, a real mini-memo (Robinbest Limited, 02873779), the problem with measured numbers, six real companies, try it three ways.
- Memo (`/screen/:number`): summary column with both verdicts and key numbers, then the detail: owners, ownership graph, designation date, flags, control paths, Cypher.
- `/portfolio`, `/what-if`, `/how-it-works` and `/results` share one page header and a section index on desktop.

## Accessibility

- Visible `ring` focus on every control.
- Graph owners are buttons whose labels read the share and any listing. The canvas pans with the arrow keys and zooms with plus, minus and zero.
- Verdicts never rely on colour alone: each carries its word.
