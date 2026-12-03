# LinkMap site

The product site and the screening app at https://trylinkmap.vercel.app. React 19, TypeScript, Vite 7, Tailwind CSS v4, shadcn/ui and react-router. The memo runs in the browser on `@relate/relate-wasm` 1.5.0. No server, keys or LLM.

## Run

```bash
cd web
npm install
npm run dev
```

Production build: `npm run build` (writes `dist/`, including one prerendered `index.html` per route, `sitemap.xml`, `robots.txt` and `llms.txt`). The shards in `public/shards` and `public/names` come from `python3 scripts/build_shards.py` at the repo root.

## Routes

- `/` what LinkMap is, the problem with measured numbers, the six example companies, try it three ways, where the database is.
- `/portfolio` screens a pasted or dropped list of up to 500 company numbers in the browser.
- `/what-if` ranks owners by how many companies one more designation would newly block.
- `/screen` and `/screen/:number` the screening app. `/screen?company=N` and `/screen?q=text` also work.
- `/how-it-works` the store, how it uses Relate (CLI, WASM, MCP, Bolt, indexes, extension), the schema with counts, data sources, questions.
- `/results` every number with its script and output file, and the limits.

## Layout

- `src/content/` typed copy and numbers (`types.ts`, read through `index.ts`).
- `src/engine/` the worker, shard closure, memo statements, verdict wording, name search and markdown memo.
- `src/screen/` the memo dossier: summary, rulings, ownership graph (pan and zoom), owners, designation date, flags, control paths, Cypher.
- `build/prerender.ts` the per-route HTML, JSON-LD, sitemap, robots and llms.txt.
- `DESIGN.md` colour, type and shape tokens.

## Check

```bash
npm run build
node scripts/screening_check.mjs        # page values against scripts/memo.py, 390 and 1280
node scripts/ui_check.mjs
node scripts/memo_download_check.mjs
node scripts/link_check.mjs             # every repo path the site links to is tracked
node scripts/route_shots.mjs /tmp/shots # screenshots of every route at 390 and 1280
node scripts/og_image.mjs               # rewrites public/og.png from the built landing page
```

Playwright needs `npx playwright install chromium`.

## What is live and what is recorded

Live: ownership chains, effective shares, the 25% verdict, witness counts, control paths, the OFAC 50 Percent Rule and the UK owned-or-controlled test, all computed in the browser. Recorded: the Companies House PSC snapshot of 2026-12-01, the OFAC SDN list and the UK Sanctions List as downloaded on 1 Dec 2026, and the build-time matching between them.
