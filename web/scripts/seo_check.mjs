import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { serve } from './serve.mjs';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(web, '..');
const dist = process.env.LINKMAP_DIST ?? join(web, 'dist');
const ORIGIN = 'https://trylinkmap.vercel.app';
const examples = [...new Set([...readFileSync(join(web, 'src', 'content', 'examples.ts'), 'utf8').matchAll(/number: '(\w{8})'/g)].map((match) => match[1]))];

const caseSlugs = [...readFileSync(join(web, 'src', 'content', 'cases.ts'), 'utf8').matchAll(/slug: '([a-z0-9-]+)'/g)].map((match) => match[1]);

const routes = [
  { path: '/', types: ['WebSite', 'WebApplication', 'Dataset', 'FAQPage', 'SoftwareSourceCode'] },
  { path: '/screen', types: ['WebApplication', 'BreadcrumbList'] },
  ...examples.map((number) => ({ path: `/screen/${number}`, types: ['WebPage', 'Dataset', 'BreadcrumbList'] })),
  { path: '/portfolio', types: ['WebApplication', 'BreadcrumbList'] },
  { path: '/what-if', types: ['Dataset', 'BreadcrumbList'] },
  { path: '/how-it-works', types: ['Dataset', 'FAQPage', 'SoftwareSourceCode', 'BreadcrumbList'] },
  { path: '/results', types: ['Dataset', 'SoftwareSourceCode', 'BreadcrumbList'] },
  { path: '/cases', types: ['Dataset', 'BreadcrumbList'] },
  { path: '/judges', types: ['SoftwareSourceCode', 'BreadcrumbList'] },
  ...caseSlugs.map((slug) => ({ path: `/cases/${slug}`, types: ['Article', 'BreadcrumbList'] })),
];

const lines = [];
let passed = 0;
let failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed += 1;
  else failed += 1;
  lines.push(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` | ${detail}` : ''}`);
};

const decode = (text) => text.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const metaOf = (html, attribute, key) => {
  const match = html.match(new RegExp(`<meta ${attribute}="${key}" content="([^"]*)"`));
  return match ? decode(match[1]) : null;
};
const fileFor = (path) => (path === '/' ? join(dist, 'index.html') : join(dist, path.slice(1), 'index.html'));
const distAsset = (url) => join(dist, url.replace(ORIGIN, '').replace(/^\//, ''));
const textOf = (html) => decode(html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');

const titles = new Map();
const descriptions = new Map();
const expected = new Map();

for (const route of routes) {
  const tag = route.path;
  const file = fileFor(route.path);
  if (!existsSync(file)) {
    check(`${tag} prerendered file exists`, false, file);
    continue;
  }
  const html = readFileSync(file, 'utf8');
  const title = decode(html.match(/<title>([^<]*)<\/title>/)?.[1] ?? '');
  const description = metaOf(html, 'name', 'description') ?? '';
  expected.set(route.path, title);
  check(`${tag} title under 60 chars`, title.length > 0 && title.length < 60, `${title.length}: ${title}`);
  check(`${tag} description under 160 chars`, description.length >= 70 && description.length < 160, `${description.length}`);
  titles.set(title, [...(titles.get(title) ?? []), tag]);
  descriptions.set(description, [...(descriptions.get(description) ?? []), tag]);
  const canonical = html.match(/<link rel="canonical" href="([^"]*)"/)?.[1];
  check(`${tag} canonical`, canonical === `${ORIGIN}${route.path}`, canonical ?? 'missing');
  for (const key of ['og:title', 'og:description', 'og:url', 'og:image', 'og:type', 'og:site_name']) check(`${tag} ${key}`, !!metaOf(html, 'property', key));
  for (const key of ['twitter:card', 'twitter:title', 'twitter:description', 'twitter:image']) check(`${tag} ${key}`, !!metaOf(html, 'name', key));
  const image = metaOf(html, 'property', 'og:image') ?? '';
  check(`${tag} og:image file is in dist`, image.startsWith(ORIGIN) && existsSync(distAsset(image)), image);
  check(`${tag} og:image is per route`, image !== `${ORIGIN}/og.png`, image);
  check(`${tag} og:url equals canonical`, metaOf(html, 'property', 'og:url') === canonical);
  const lds = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((match) => {
    try { return JSON.parse(match[1]); } catch { return null; }
  });
  check(`${tag} JSON-LD parses`, lds.length > 0 && lds.every(Boolean), `${lds.length} blocks`);
  const types = lds.filter(Boolean).map((ld) => ld['@type']);
  for (const type of route.types) check(`${tag} JSON-LD ${type}`, types.includes(type), types.join(','));
  const text = textOf(html);
  const faq = lds.find((ld) => ld?.['@type'] === 'FAQPage');
  if (faq) {
    const missing = faq.mainEntity.filter((item) => !text.includes(item.name) || !text.includes(item.acceptedAnswer.text.slice(0, 60)));
    check(`${tag} FAQPage questions and answers are in the page text`, missing.length === 0, `${faq.mainEntity.length} questions, ${missing.length} missing`);
  }
  const crumbs = lds.find((ld) => ld?.['@type'] === 'BreadcrumbList');
  if (crumbs) check(`${tag} breadcrumb ends at this page`, crumbs.itemListElement.at(-1)?.item === `${ORIGIN}${route.path}`);
  const root = html.slice(html.indexOf('<div id="root">'));
  const h1 = (root.match(/<h1[\s>]/g) ?? []).length;
  check(`${tag} one h1`, h1 === 1, String(h1));
  const h2 = (root.match(/<h2[\s>]/g) ?? []).length;
  if (!route.path.startsWith('/screen/')) check(`${tag} descriptive h2 headings`, h2 >= 1, String(h2));
  const internal = new Set([...root.matchAll(/href="(\/[^"#?]*)/g)].map((match) => match[1]));
  check(`${tag} internal links`, internal.size >= 6, String(internal.size));
  check(`${tag} lang en-GB`, html.includes('<html lang="en-GB">'));
}

for (const [title, paths] of titles) check(`unique title "${title.slice(0, 40)}"`, paths.length === 1, paths.join(','));
for (const [description, paths] of descriptions) check(`unique description "${description.slice(0, 40)}"`, paths.length === 1, paths.join(','));

const sitemap = readFileSync(join(dist, 'sitemap.xml'), 'utf8');
for (const route of routes) {
  const entry = sitemap.match(new RegExp(`<url><loc>${ORIGIN}${route.path.replace(/\//g, '\\/')}</loc><lastmod>(\\d{4}-\\d{2}-\\d{2})</lastmod></url>`));
  check(`sitemap lists ${route.path} with lastmod`, !!entry, entry?.[1] ?? 'missing');
}

const robots = readFileSync(join(dist, 'robots.txt'), 'utf8');
for (const bot of ['*', 'GPTBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended']) {
  check(`robots.txt allows ${bot}`, new RegExp(`User-agent: ${bot.replace('*', '\\*')}\\nAllow: /\\n`).test(robots));
}
check('robots.txt names the sitemap', robots.includes(`Sitemap: ${ORIGIN}/sitemap.xml`));

const llms = readFileSync(join(dist, 'llms.txt'), 'utf8');
check('llms.txt starts with a title and summary', /^# LinkMap\n\n> /.test(llms));
check('llms.txt links llms-full.txt', llms.includes('/llms-full.txt'));
const full = readFileSync(join(dist, 'llms-full.txt'), 'utf8');
const cypherBlocks = (full.match(/```cypher/g) ?? []).length;
check('llms-full.txt carries the memo Cypher', cypherBlocks >= 10, `${cypherBlocks} cypher blocks`);
const cited = [...new Set([...full.matchAll(/results\/[\w./-]+\.(?:txt|json|tsv)/g)].map((match) => match[0]))];
const missingCited = cited.filter((path) => !existsSync(join(repo, path)));
check('llms-full.txt cites results files that exist', cited.length >= 15 && missingCited.length === 0, `${cited.length} cited, missing: ${missingCited.join(',') || 'none'}`);
check('llms.txt lists the cases', caseSlugs.length >= 5 && caseSlugs.every((slug) => llms.includes(`/cases/${slug}`)), `${caseSlugs.length} cases`);
for (const section of ['## The data', '## Measured results', '## Cases', '## The Cypher behind the memo', '## Limits', '## Questions']) check(`llms-full.txt has "${section}"`, full.includes(section));
check('llms-full.txt says not legal advice', full.includes('Not legal advice'));

const server = await serve([['/', dist]]);
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
for (const route of routes) {
  const page = await browser.newPage();
  await page.goto(`${base}${route.path}`);
  await page.waitForFunction(() => !document.querySelector('.prerender'), null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(400);
  const rendered = await page.evaluate(() => ({
    title: document.title,
    h1: document.querySelectorAll('h1').length,
    canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href'),
    image: document.querySelector('meta[property="og:image"]')?.getAttribute('content'),
  }));
  check(`${route.path} rendered title equals prerendered`, rendered.title === expected.get(route.path), rendered.title);
  check(`${route.path} rendered page has one h1`, rendered.h1 === 1, String(rendered.h1));
  check(`${route.path} rendered canonical`, rendered.canonical === `${ORIGIN}${route.path}`, rendered.canonical ?? 'missing');
  check(`${route.path} rendered og:image is per route`, !!rendered.image && rendered.image !== `${ORIGIN}/og.png`, rendered.image ?? 'missing');
  await page.close();
}
await browser.close();
server.close();

const report = [`LinkMap SEO and AEO check, web/dist, ${new Date().toISOString()}`, `Script: web/scripts/seo_check.mjs after npm --prefix web run build. ${routes.length} routes.`, '', ...lines, '', `${passed} passed, ${failed} failed`, ''].join('\n');
writeFileSync(process.env.LINKMAP_SEO_OUT ?? join(repo, 'results', 'seo_check.txt'), report);
process.stdout.write(report.split('\n').filter((line) => !line.startsWith('PASS')).join('\n'));
process.exit(failed ? 1 : 0);
