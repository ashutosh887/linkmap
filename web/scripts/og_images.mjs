import { chromium } from 'playwright';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(web, 'public', 'og');
mkdirSync(out, { recursive: true });
const mark = readFileSync(join(web, 'brand', 'linkmark.svg'), 'utf8');
const exampleNames = Object.fromEntries(
  [...readFileSync(join(web, 'src', 'content', 'examples.ts'), 'utf8').matchAll(/number: '(\d{8})', name: '([^']+)', chip: '([^']+)'/g)].map(([, number, name, chip]) => [number, { name, chip }]),
);

const cards = [
  { file: 'home', kicker: 'Sanctions screening for UK companies', title: 'See who really owns a UK company, and whether sanctions reach it.', foot: 'trylinkmap.vercel.app' },
  { file: 'screen', kicker: 'Screen a company', title: 'Owners through chains, the OFAC 50% rule and the UK test, in one memo.', foot: 'trylinkmap.vercel.app/screen' },
  { file: 'portfolio', kicker: 'Screen a portfolio', title: 'Up to 500 UK companies at once. Nothing leaves your browser.', foot: 'trylinkmap.vercel.app/portfolio' },
  { file: 'what-if', kicker: 'What if', title: 'How many companies one designation would block, in a rolled-back transaction.', foot: 'trylinkmap.vercel.app/what-if' },
  { file: 'how-it-works', kicker: 'How it works', title: 'One Relate graph, Cypher you can rerun, open in Neo4j or your agent.', foot: 'trylinkmap.vercel.app/how-it-works' },
  { file: 'results', kicker: 'Results', title: 'Every number with the script and output file behind it.', foot: 'trylinkmap.vercel.app/results' },
  ...Object.entries(exampleNames).map(([number, { name, chip }]) => ({ file: `screen-${number}`, kicker: `Screening memo for company ${number}`, title: name, pill: chip, foot: `trylinkmap.vercel.app/screen/${number}` })),
];

const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const page = (card) => `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: B; src: url(/fonts/public-sans-latin-wght-normal.woff2) format('woff2'); font-weight: 100 900; }
@font-face { font-family: M; src: url(/fonts/public-sans-latin-wght-normal.woff2) format('woff2'); font-weight: 100 900; }
* { margin: 0; box-sizing: border-box; }
body { width: 1200px; height: 630px; background: #ffffff; color: #18233b; font-family: B, sans-serif; position: relative; overflow: hidden; }
.grid { position: absolute; inset: 0; background-image: linear-gradient(to right, rgb(20 20 43 / .07) 1px, transparent 1px), linear-gradient(to bottom, rgb(20 20 43 / .07) 1px, transparent 1px); background-size: 40px 40px; mask-image: radial-gradient(ellipse 80% 70% at 70% 30%, #000 30%, transparent 85%); }
.wrap { position: relative; height: 100%; padding: 64px 72px; display: flex; flex-direction: column; }
.brand { display: flex; align-items: center; gap: 14px; font-size: 34px; font-weight: 600; letter-spacing: -0.02em; }
.brand svg { width: 44px; height: 44px; }
.kicker { margin-top: 64px; font-size: 26px; color: #4f586b; font-weight: 500; }
h1 { margin-top: 16px; font-size: ${card.pill ? 76 : 62}px; line-height: 1.04; font-weight: 600; letter-spacing: -0.035em; max-width: 980px; }
.pill { margin-top: 28px; display: inline-flex; align-self: flex-start; align-items: center; gap: 10px; border: 1.5px solid #d6dae0; background: #fff; border-radius: 999px; padding: 10px 22px; font-size: 26px; font-weight: 500; }
.pill i { width: 10px; height: 10px; border-radius: 99px; background: #14142b; }
.foot { margin-top: auto; display: flex; justify-content: space-between; font-family: M, sans-serif; font-size: 22px; color: #4f586b; font-variant-numeric: tabular-nums; }
</style></head><body><div class="grid"></div><div class="wrap">
<div class="brand">${mark}LinkMap</div>
<p class="kicker">${escape(card.kicker)}</p>
<h1>${escape(card.title)}</h1>
${card.pill ? `<span class="pill"><i></i>${escape(card.pill)}</span>` : ''}
<p class="foot"><span>${escape(card.foot)}</span><span>Companies House register of 1 Dec 2026</span></p>
</div></body></html>`;

const dir = mkdtempSync(join(tmpdir(), 'og-'));
for (const card of cards) writeFileSync(join(dir, `${card.file}.html`), page(card));
const server = await serve([
  ['/fonts/', join(web, 'node_modules/@fontsource-variable/public-sans/files')],
  ['/mono/', join(web, 'node_modules/@fontsource-variable/public-sans/files')],
  ['/', dir],
]);
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
for (const card of cards) {
  await tab.goto(`${base}/${card.file}.html`);
  await tab.evaluate(() => document.fonts.ready);
  await tab.screenshot({ path: join(out, `${card.file}.png`) });
  console.log(`og/${card.file}.png`);
}
copyFileSync(join(out, 'home.png'), join(web, 'public', 'og.png'));
await browser.close();
server.close();
console.log(`wrote ${cards.length} cards and public/og.png`);
