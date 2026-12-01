# LinkMap browser page

A static page that runs the repo's Cypher in the browser on `@relate/relate-wasm` 1.5.0. No server, keys or LLM.

## Run

```bash
cd web
npm install
npm run dev
```

Open the printed address. Add `?company=00186222` to open a memo directly, `?store=memory` to skip OPFS.

Production build: `npm run build`, then serve `dist/` from any static host that sends `.wasm` as `application/wasm`.

## How it loads data

The browser build cannot open a `.rl` file or a URL, only `opfs://` and in-memory stores. `public/linkmap-web.rl` is the committed store. `public/linkmap-web.json.gz` holds the same rows, exported from it by `scripts/export_web_data.py`. The worker loads them with parameterised `UNWIND` statements, then keeps the graph in OPFS so a second visit skips the import.

## Rebuild the data

```bash
python3 scripts/build_web_store.py --fill-edges 150000
npm run build
```

`scripts/build_web_store.py` selects every company listed on or owned through a sanctioned-listed party, the frozen eval set, company 00186222 and every owner of those at any depth, then fills with seeded random companies. Counts go to `results/web_store_counts.txt`. `scripts/web_store_parity.py` checks that memos match the full store.

## Measure

```bash
npm run build
node scripts/browser_spike.mjs
node scripts/ui_check.mjs
```

Playwright needs `npx playwright install chromium`. The spike writes `results/browser_spike.txt` and needs `data/spike/linkmap-full.json.gz`, made with `python3 scripts/export_web_data.py --database linkmap.rl --out data/spike/linkmap-full.json.gz`.

## What is live and what is recorded

Live: ownership chains, effective shares, the 25% verdict, witness counts, control paths and the OFAC 50 Percent Rule aggregate, all computed in the browser. Recorded: the Companies House PSC snapshot of 2026-12-01 and the OFAC SDN list as downloaded on 1 Dec 2026, plus the build-time name join between them.
