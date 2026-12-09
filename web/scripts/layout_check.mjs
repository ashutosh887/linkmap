import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const demoCompany = JSON.parse(readFileSync(join(web, '..', 'facts', 'identity.json'), 'utf8')).demo_company.number;
const option = (name, fallback) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : fallback;
};
const dist = option('--dist', join(web, 'dist'));
const shots = option('--shots', null);
const out = option('--out', null);
const port = Number(option('--port', 0));
const routes = option('--routes', `/,/screen/${demoCompany},/screen/01965149,/judges,/results,/how-it-works,/what-if,/portfolio,/cases,/cases/ownership-loop`).split(',');
const viewports = option('--viewports', '390x844,1280x800').split(',').map((size) => size.split('x').map(Number));

const lines = [];
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed += 1;
  lines.push(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` | ${detail}` : ''}`);
};

const inPage = () => {
  const selectorOf = (el) => {
    const parts = [];
    let node = el;
    while (node && node.nodeType === 1 && parts.length < 3) {
      if (node.id) { parts.unshift(`#${node.id}`); break; }
      let part = node.tagName.toLowerCase();
      const testid = node.getAttribute('data-testid');
      if (testid) part += `[data-testid=${testid}]`;
      else {
        const cls = [...node.classList].filter((name) => !name.includes(':')).slice(0, 2).join('.');
        if (cls) part += `.${cls}`;
      }
      parts.unshift(part);
      node = node.parentElement;
    }
    return parts.join('>');
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && !el.closest('[hidden], .sr-only');
  };
  const clippedBy = (el) => {
    for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (['auto', 'scroll', 'hidden', 'clip'].includes(s.overflowX)) return p;
    }
    return null;
  };
  const vw = document.documentElement.clientWidth;
  const overflowing = [];
  for (const el of document.body.querySelectorAll('*')) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.right > vw + 1 || r.left < -1) {
      if (clippedBy(el)) continue;
      overflowing.push(`${selectorOf(el)} left=${Math.round(r.left)} right=${Math.round(r.right)}`);
    }
  }
  const small = [];
  for (const el of document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab]')) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    const inline = el.tagName === 'A' && getComputedStyle(el).display === 'inline' && !!el.closest('p, li, td, dd, figcaption, small');
    if (inline) continue;
    if (r.height < 44 || r.width < 24) small.push(`${selectorOf(el)} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24)}" ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  const clipped = [];
  for (const el of document.body.querySelectorAll('p, h1, h2, h3, h4, li, td, th, dt, dd, span, a, button, label, code')) {
    if (!visible(el) || !el.textContent?.trim() || el.getBoundingClientRect().width <= 1) continue;
    const s = getComputedStyle(el);
    const hides = ['hidden', 'clip'].includes(s.overflowX) || ['hidden', 'clip'].includes(s.overflowY);
    if (!hides) continue;
    if (s.textOverflow === 'ellipsis' && el.title) continue;
    if (el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2) clipped.push(`${selectorOf(el)} "${el.textContent.trim().slice(0, 30)}" ${el.scrollWidth}/${el.clientWidth}x${el.scrollHeight}/${el.clientHeight}`);
  }
  const tables = [];
  for (const table of document.querySelectorAll('table')) {
    if (!visible(table)) continue;
    const scroller = clippedBy(table);
    const r = table.getBoundingClientRect();
    if (!scroller && r.right > vw + 1) tables.push(`${selectorOf(table)} right=${Math.round(r.right)} without a scroll container`);
    if (scroller && getComputedStyle(scroller).overflowX !== 'auto' && getComputedStyle(scroller).overflowX !== 'scroll' && table.scrollWidth > scroller.clientWidth + 1) tables.push(`${selectorOf(table)} cut by ${selectorOf(scroller)}`);
  }
  const header = document.querySelector('header')?.getBoundingClientRect();
  const fixed = [...document.querySelectorAll('body *')].filter((el) => {
    const s = getComputedStyle(el);
    return visible(el) && s.position === 'fixed' && el.getBoundingClientRect().height > 0 && !el.closest('header');
  }).map((el) => `${selectorOf(el)} ${Math.round(el.getBoundingClientRect().top)}..${Math.round(el.getBoundingClientRect().bottom)}`);
  return { scrollWidth: document.documentElement.scrollWidth, vw, overflowing: overflowing.slice(0, 12), small, clipped: clipped.slice(0, 12), tables, fixed, header: header ? Math.round(header.height) : 0 };
};

const server = await serve([['/', dist]], port);
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
try {
  for (const [width, height] of viewports) {
    for (const route of routes) {
      const tag = `${route} @${width}:`;
      const page = await browser.newPage({ viewport: { width, height } });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(`${base}${route}`, { waitUntil: 'load' });
      await page.waitForFunction(() => !document.querySelector('.prerender'), null, { timeout: 30000 }).catch(() => {});
      if (route.startsWith('/screen/')) await page.waitForFunction(() => document.querySelector('aside[aria-label="Memo summary"]'), null, { timeout: 120000 }).catch(() => {});
      await page.waitForTimeout(800);
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise((resolve) => setTimeout(resolve, 30)); }
        window.scrollTo(0, 0);
      });
      await page.waitForTimeout(600);
      const m = await page.evaluate(inPage);
      check(`${tag} no horizontal scroll`, m.scrollWidth <= m.vw, `${m.scrollWidth} > ${m.vw}`);
      check(`${tag} nothing past the viewport edge`, m.overflowing.length === 0, m.overflowing.join(' ; '));
      check(`${tag} tap targets 44 px tall`, m.small.length === 0, `${m.small.length}: ${m.small.slice(0, 10).join(' ; ')}`);
      check(`${tag} no clipped text`, m.clipped.length === 0, m.clipped.join(' ; '));
      check(`${tag} tables fit or scroll`, m.tables.length === 0, m.tables.join(' ; '));
      check(`${tag} no page errors`, errors.length === 0, errors.join(' / '));
      if (m.fixed.length) lines.push(`NOTE ${tag} fixed elements: ${m.fixed.join(' ; ')}`);
      if (shots) await page.screenshot({ path: join(shots, `page-${width}${route.replace(/\//g, '_') || '_'}.png`), fullPage: true });
      await page.close();
    }
  }
} finally {
  await browser.close();
  server.close();
}

const report = [`LinkMap layout check, ${new Date().toISOString()}`, `dist ${dist}`, '', ...lines, '', `${lines.filter((line) => !line.startsWith('NOTE')).length - failed} passed, ${failed} failed`, ''].join('\n');
if (out) {
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, report);
}
process.stdout.write(report.split('\n').filter((line) => !line.startsWith('PASS')).join('\n'));
process.exit(failed ? 1 : 0);
