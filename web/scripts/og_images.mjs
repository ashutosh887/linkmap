import { chromium } from 'playwright';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(web, 'public', 'og');
mkdirSync(out, { recursive: true });
const css = readFileSync(join(web, 'src', 'index.css'), 'utf8');
const token = (name) => css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`))[1];
const primary = token('primary');
const onPrimary = token('primary-foreground');
const glyph = readFileSync(join(web, 'brand', 'linkmark.svg'), 'utf8').trim().replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')
  .replaceAll('currentColor', onPrimary).replace(/style="fill:var\(--background,#[0-9a-fA-F]{6}\)"/g, `fill="${primary}"`);
const mark = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="${primary}"/><g transform="translate(3.2 3.2) scale(0.8)">${glyph}</g></svg>`;
const heroTitle = readFileSync(join(web, 'src', 'content', 'hero.ts'), 'utf8').match(/title: '([^']+)'/)[1];
const exampleNames = Object.fromEntries(
  [...readFileSync(join(web, 'src', 'content', 'examples.ts'), 'utf8').matchAll(/number: '(\d{8})', name: '([^']+)', chip: '([^']+)'/g)].map(([, number, name, chip]) => [number, { name, chip }]),
);

const cards = [
  { file: 'home', kicker: 'Sanctions screening: UK, Latvia, Estonia, Slovakia, plus LEI parents', title: heroTitle, foot: 'trylinkmap.vercel.app' },
  { file: 'screen', kicker: 'Screen a company', title: 'Owners through chains, the OFAC 50% rule and the UK test, in one memo.', foot: 'trylinkmap.vercel.app/screen' },
  { file: 'portfolio', kicker: 'Screen a portfolio', title: 'Up to 500 UK companies at once. Nothing leaves your browser.', foot: 'trylinkmap.vercel.app/portfolio' },
  { file: 'what-if', kicker: 'What if', title: 'How many companies one designation would block, in a rolled-back transaction.', foot: 'trylinkmap.vercel.app/what-if' },
  { file: 'how-it-works', kicker: 'How it works', title: 'One Relate graph, Cypher you can rerun, open in Neo4j or your agent.', foot: 'trylinkmap.vercel.app/how-it-works' },
  { file: 'results', kicker: 'Results', title: 'Every number with the script and output file behind it.', foot: 'trylinkmap.vercel.app/results' },
  ...Object.entries(exampleNames).map(([number, { name, chip }]) => ({ file: `screen-${number}`, kicker: `Screening memo for company ${number}`, title: name, pill: chip, foot: `trylinkmap.vercel.app/screen/${number}` })),
];

const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const page = (card) => `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: B; src: url(/fonts/geist-latin-wght-normal.woff2) format('woff2'); font-weight: 100 900; }
@font-face { font-family: M; src: url(/mono/geist-mono-latin-wght-normal.woff2) format('woff2'); font-weight: 100 900; }
* { margin: 0; box-sizing: border-box; }
body { width: 1200px; height: 630px; background: #ffffff; color: #0a0a0a; font-family: B, sans-serif; position: relative; overflow: hidden; }
.bar { position: absolute; left: 0; right: 0; top: 0; height: 10px; background: ${primary}; }
.wrap { position: relative; height: 100%; padding: 72px 80px 64px; display: flex; flex-direction: column; }
.brand { display: flex; align-items: center; gap: 16px; font-size: 34px; font-weight: 600; letter-spacing: -0.025em; }
.brand svg { width: 48px; height: 48px; }
.kicker { margin-top: 64px; font-size: 26px; color: #525252; font-weight: 500; }
h1 { margin-top: 18px; font-size: ${card.pill ? 76 : 64}px; line-height: 1.06; font-weight: 600; letter-spacing: -0.04em; max-width: 1000px; text-wrap: balance; }
.pill { margin-top: 30px; display: inline-flex; align-self: flex-start; align-items: center; gap: 10px; border: 1.5px solid #e5e5e5; background: #fafafa; border-radius: 999px; padding: 10px 22px; font-size: 26px; font-weight: 500; }
.pill i { width: 10px; height: 10px; border-radius: 99px; background: ${primary}; }
.foot { margin-top: auto; padding-top: 24px; border-top: 1.5px solid #e5e5e5; display: flex; justify-content: space-between; font-family: M, monospace; font-size: 21px; color: #525252; font-variant-numeric: tabular-nums; }
</style></head><body><div class="bar"></div><div class="wrap">
<div class="brand">${mark}LinkMap</div>
<p class="kicker">${escape(card.kicker)}</p>
<h1>${escape(card.title)}</h1>
${card.pill ? `<span class="pill"><i></i>${escape(card.pill)}</span>` : ''}
<p class="foot"><span>${escape(card.foot)}</span><span>Companies House register of 1 Dec 2026</span></p>
</div></body></html>`;

const dir = mkdtempSync(join(tmpdir(), 'og-'));
for (const card of cards) writeFileSync(join(dir, `${card.file}.html`), page(card));
const server = await serve([
  ['/fonts/', join(web, 'node_modules/@fontsource-variable/geist/files')],
  ['/mono/', join(web, 'node_modules/@fontsource-variable/geist-mono/files')],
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
