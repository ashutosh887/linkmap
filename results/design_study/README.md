# Design study, 3 Dec 2026

`node web/scripts/design_study.mjs` from the repo root loads eight public home pages in Chromium at 1280x800, saves a hero shot and a full page (full pages then resized to 2400 px tall with `sips`), and writes computed styles to `measurements.json`: h1 and h2 size, weight and tracking, paragraph size, line height and width, and counts of elements with a box shadow, a border, a gradient background, and the most common radii in the first 4,000 elements.

| Site | h1 | h2 | Body | Shadows / borders / gradients | Top radii |
|---|---|---|---|---|---|
| vercel.com | 64 px, 400, -0.06em, Geist | 56 px, 450 | 16/24, 24/32 lead | 20 / 8 / 9 | 6 px, full |
| linear.app | 64 px, 510, -0.022em, Inter | 40-48 px, 510 | 15/24 at 378 px wide | 39 / 90 / 56 | full, 8 px |
| ramp.com | 64 px, 400, Lausanne | 28-48 px, 400 | 13-14 px | 5 / 20 / 7 | 12 px, 6 px |
| stripe.com | 48 px, 300, -0.02em, Sohne | 32-56 px, 300 | 14-32 px | 7 / 75 / 26 | 4 px, 6 px |
| sayari.com | 60/72, 900, Merriweather | 38 px, 900 | 18/30.6 at 620 px (65ch) | 0 / 54 / 0 | 8 px, 4 px |
| opensanctions.org | 32/48, 700, Mona Sans | 25.6 px, 700 | 20/30 at 736 px | 36 / 30 / 1 | 6 px, 4 px |
| mercury.com | 45 px, 480, Arcadia | 28-42 px, 480 | 14/19.6 | 6 / 33 / 1 | 4 px, 12 px |
| ycombinator.com | serif display, 48 px h2, 400 | 48 px, 400 | 14/19.6 | 32 / 7 / 42 | 12 px, 4 px |

## What they share

- **Type scale.** Display 48 to 64 px at weights 300 to 510, tight tracking (-0.02 to -0.06em). Section heads 40 to 56 px, often the same weight as the h1. Large type stays light; boldness comes from size.
- **Line length.** Body copy at 15 to 20 px is set 380 to 740 px wide, which is 55 to 70 characters. Ledes are one or two lines (Linear: two short lines; Vercel: three phrases).
- **Spacing rhythm.** Sections run 96 to 160 px apart at 1280. The hero has room above the h1 (Vercel and YC centre the h1 in the first viewport).
- **Colour restraint.** Each site has one accent at most: Stripe violet, Ramp lime, YC orange, Sayari ochre. Vercel and Linear are monochrome. Primary buttons are ink (black or navy) on Vercel, Ramp, Sayari, YC and Linear (white on dark).
- **Borders over shadows.** Sayari has 0 shadowed elements; Ramp 5, Mercury 6, Stripe 7. Cards and tables are separated by 1 px hairlines. Radii are small: 4 to 8 px dominate everywhere except pill buttons.
- **Section structure.** Left-aligned section heads with a short lede, often a link at the right ("Every result" style). Content follows in a grid of real items, not icon tiles.
- **Product shots.** Linear and Ramp show the real product in a framed panel straight after the hero; Sayari shows real report cards. The product is the hero image.
- **Motion.** Ramp ticks real counters; Stripe counts live GDP share. Linear fades the product in. There are no looping decorative animations behind the text.
- **Background.** Flat canvas (Vercel #fafafa, YC #f5f5ee, Sayari #faf8f4). Gradients appear only as a single brand artwork (Stripe) or a photograph (Mercury).
- **Domain peers.** OpenSanctions and Sayari both lead with data counts (1,812,192 entities, 507 sources; 12B+ records) and a search box. Sayari pairs a serif display with a sans body in navy and ochre.

## AI-slop tells found on LinkMap before this change (`linkmap-before-home-full.jpg`)

- An animated drifting node graph and a 32 px grid behind the hero and every page header.
- `rounded-2xl` and `rounded-3xl` cards with soft shadows; three shadow tokens.
- Ultramarine used for buttons, active nav, kickers, pills and the brand at once.
- A "brand" pill with a dot above the h1, dot pills on every case card, and three competing badge components (Pill, shadcn Badge, Stamp).
- Bricolage Grotesque, a quirky display face, for body text and tables.
- `reveal` hid every section at opacity 0 until an IntersectionObserver fired, so full-page captures, print and slow devices saw empty bands (visible as blank blocks in the before shot).

## After (`linkmap-after-*.jpg`)

The shared layer is changed: tokens, header, footer and primitives (see `web/DESIGN.md`). Page bodies are untouched and still carry the long landing h1, dark code tiles and 2-column card grids; page agents apply the system next.
