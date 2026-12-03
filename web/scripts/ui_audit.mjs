import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const outIndex = args.indexOf('--out');
const outFile = outIndex >= 0 ? args[outIndex + 1] : null;
const positional = args.filter((arg, index) => !arg.startsWith('--') && index !== outIndex + 1);
const base = (process.env.LINKMAP_URL ?? positional[0] ?? 'http://127.0.0.1:5303').replace(/\/$/, '');
const axeSource = readFileSync(join(web, 'node_modules/axe-core/axe.min.js'), 'utf8');
const routes = ['/', '/portfolio', '/what-if', '/results', '/how-it-works', '/cases', '/cases/ownership-loop'];
const viewports = [[390, 844], [1280, 800]];

const inPage = () => {
  const selectorOf = (el) => {
    if (el.id) return `#${el.id}`;
    const parts = [];
    let node = el;
    while (node && node.nodeType === 1 && parts.length < 3) {
      let part = node.tagName.toLowerCase();
      const cls = [...node.classList].slice(0, 2).join('.');
      if (cls) part += `.${cls}`;
      parts.unshift(part);
      node = node.parentElement;
    }
    return parts.join('>');
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
  };
  const overflowX = (el) => ['auto', 'scroll'].includes(getComputedStyle(el).overflowX);

  const vw = window.innerWidth;
  const overflowing = [];
  for (const el of document.body.querySelectorAll('*')) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.right > vw + 1 || r.width > vw + 1) {
      let clipped = false;
      for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
        if (overflowX(p) || getComputedStyle(p).overflowX === 'hidden') { clipped = true; break; }
      }
      if (!clipped) overflowing.push(`${selectorOf(el)} w=${Math.round(r.width)} right=${Math.round(r.right)}`);
    }
  }

  const small44 = [];
  const small24 = [];
  const interactive = document.querySelectorAll('a, button, input, select, textarea, [role=button], summary');
  for (const el of interactive) {
    if (!visible(el) || el.type === 'hidden') continue;
    if (el.closest('[aria-hidden="true"]') && el.tabIndex < 0) continue;
    const r = el.getBoundingClientRect();
    const inline = el.tagName === 'A' && getComputedStyle(el).display === 'inline' && !!el.closest('p, li, td, dd');
    const label = `${selectorOf(el)} ${Math.round(r.width)}x${Math.round(r.height)}`;
    if (r.width < 24 || r.height < 24) small24.push(label);
    if ((r.width < 44 || r.height < 44) && !inline) small44.push(label);
  }

  const headings = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(visible).map((h) => Number(h.tagName[1]));
  const h1Count = headings.filter((level) => level === 1).length;
  const skips = [];
  headings.forEach((level, index) => {
    const previous = index ? headings[index - 1] : 0;
    if (level > previous + 1) skips.push(`h${previous || 0}->h${level}`);
  });

  const unnamed = [];
  for (const el of document.querySelectorAll('input, select, textarea')) {
    if (!visible(el) || ['hidden', 'submit', 'button'].includes(el.type)) continue;
    const named = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.getAttribute('title')
      || (el.labels && el.labels.length && [...el.labels].some((l) => l.textContent.trim()));
    if (!named) unnamed.push(selectorOf(el));
  }
  for (const el of document.querySelectorAll('button, a[href], [role=button]')) {
    if (!visible(el)) continue;
    const named = (el.textContent || '').trim() || el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.getAttribute('title') || el.querySelector('img[alt]:not([alt=""])');
    if (!named) unnamed.push(`${selectorOf(el)} (no name)`);
  }

  const tables = [];
  for (const table of document.querySelectorAll('table')) {
    if (!visible(table)) continue;
    let scroller = null;
    for (let p = table.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      if (overflowX(p)) { scroller = p; break; }
    }
    const container = scroller ?? table.parentElement;
    const wide = table.scrollWidth > container.clientWidth + 1 || table.getBoundingClientRect().right > vw + 1;
    tables.push({ selector: selectorOf(table), wide, scrolls: !!scroller, scrollable: !!scroller && scroller.scrollWidth > scroller.clientWidth + 1 });
  }

  return {
    overflow: document.documentElement.scrollWidth > window.innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
    overflowing: overflowing.slice(0, 15),
    small44,
    small24,
    h1Count,
    skips,
    unnamed,
    tables,
  };
};

const focusRingCheck = async (page) => {
  const bad = [];
  let count = 0;
  await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
  for (let i = 0; i < 60; i += 1) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const s = getComputedStyle(el);
      const ringed = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0;
      const shadow = s.boxShadow !== 'none';
      const id = el.id ? `#${el.id}` : `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}`;
      return { id: `${id} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24)}"`, ok: ringed || shadow, key: `${el.tagName}|${el.outerHTML.slice(0, 80)}` };
    });
    if (!info) continue;
    count += 1;
    if (!info.ok) bad.push(info.id);
  }
  return { count, bad };
};

const browser = await chromium.launch();
const rows = [];
const totals = { axe: {}, axeNodes: 0, overflow: 0, small44: 0, small24: 0, noRing: 0, headingIssues: 0, unnamed: 0, tablesNoScroll: 0 };
const details = [];

for (const [width, height] of viewports) {
  for (const path of routes) {
    const page = await browser.newPage({ viewport: { width, height } });
    const tag = `${path} @${width}`;
    try {
      await page.goto(`${base}${path}`, { waitUntil: 'load' });
      await page.waitForTimeout(800);
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 400) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); }
        window.scrollTo(0, 0);
      });
      await page.waitForTimeout(900);
      if (path === '/portfolio') {
        await page.click('#portfolio-sample', { timeout: 10000 }).catch(() => {});
        await page.waitForFunction(
          () => document.querySelectorAll('table tbody tr').length > 0 || /\bdone\b/i.test(document.body.innerText),
          null,
          { timeout: 120000 },
        ).catch(() => {});
        await page.waitForTimeout(800);
      }
      await page.addScriptTag({ content: axeSource });
      const axe = await page.evaluate(() => window.axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice'] },
      }));
      const axeCounts = {};
      for (const v of axe.violations) {
        axeCounts[v.id] = { nodes: v.nodes.length, impact: v.impact, targets: v.nodes.slice(0, 3).map((n) => n.target.join(' ')) };
        totals.axe[v.id] = (totals.axe[v.id] ?? 0) + v.nodes.length;
        totals.axeNodes += v.nodes.length;
      }
      const m = await page.evaluate(inPage);
      const ring = await focusRingCheck(page);
      const headingIssues = m.skips.length + (m.h1Count === 1 ? 0 : 1);
      const tablesNoScroll = m.tables.filter((t) => t.wide && !t.scrolls).length;
      const axeTotal = Object.values(axeCounts).reduce((sum, v) => sum + v.nodes, 0);
      totals.overflow += m.overflow ? 1 : 0;
      totals.small44 += m.small44.length;
      totals.small24 += m.small24.length;
      totals.noRing += ring.bad.length;
      totals.headingIssues += headingIssues;
      totals.unnamed += m.unnamed.length;
      totals.tablesNoScroll += tablesNoScroll;
      rows.push([tag, axeTotal, Object.keys(axeCounts).length, m.overflow ? `yes(${m.scrollWidth})` : 'no', m.small44.length, m.small24.length, `${ring.bad.length}/${ring.count}`, `h1=${m.h1Count} skips=${m.skips.length}`, m.unnamed.length, m.tables.length ? `${m.tables.length}t/${m.tables.filter((t) => t.scrolls).length}scroll/${tablesNoScroll}bad` : '-']);
      details.push({ tag, axeCounts, m, ring });
    } catch (error) {
      rows.push([tag, `ERROR ${error.message.split('\n')[0]}`]);
    }
    await page.close();
  }
}
await browser.close();

const header = ['route@vw', 'axe nodes', 'axe rules', 'h-overflow', '<44', '<24', 'no-ring', 'headings', 'unnamed', 'tables'];
const lines = [];
lines.push(`LinkMap UI audit, base ${base}, ${new Date().toISOString()}`);
if (process.env.UI_AUDIT_NOTE) lines.push(process.env.UI_AUDIT_NOTE);
lines.push('');
lines.push(header.join(' | '));
for (const row of rows) lines.push(row.join(' | '));
lines.push('');
lines.push('TOTALS');
lines.push(`axe violating nodes: ${totals.axeNodes}`);
lines.push(`axe by rule: ${Object.entries(totals.axe).sort((a, b) => b[1] - a[1]).map(([id, n]) => `${id}=${n}`).join(', ') || 'none'}`);
lines.push(`color-contrast nodes: ${totals.axe['color-contrast'] ?? 0}`);
lines.push(`horizontal overflow route/viewports: ${totals.overflow}`);
lines.push(`targets <44 (standalone): ${totals.small44}`);
lines.push(`targets <24: ${totals.small24}`);
lines.push(`focus without visible ring: ${totals.noRing}`);
lines.push(`heading issues: ${totals.headingIssues}`);
lines.push(`unnamed controls: ${totals.unnamed}`);
lines.push(`wide tables without scroll container: ${totals.tablesNoScroll}`);
lines.push('');
lines.push('DETAILS');
for (const { tag, axeCounts, m, ring } of details) {
  lines.push(`== ${tag}`);
  for (const [id, v] of Object.entries(axeCounts)) lines.push(`  axe ${id} (${v.impact}) x${v.nodes}: ${v.targets.join(' | ')}`);
  if (m.overflowing.length) lines.push(`  overflowing: ${m.overflowing.join(' ; ')}`);
  if (m.small24.length) lines.push(`  <24: ${m.small24.slice(0, 8).join(' ; ')}`);
  if (m.small44.length) lines.push(`  <44: ${m.small44.slice(0, 8).join(' ; ')}${m.small44.length > 8 ? ` ... +${m.small44.length - 8}` : ''}`);
  if (ring.bad.length) lines.push(`  no ring: ${[...new Set(ring.bad)].slice(0, 8).join(' ; ')}`);
  if (m.skips.length || m.h1Count !== 1) lines.push(`  headings: h1=${m.h1Count} skips=${m.skips.join(',') || 'none'}`);
  if (m.unnamed.length) lines.push(`  unnamed: ${m.unnamed.slice(0, 8).join(' ; ')}`);
  for (const t of m.tables) lines.push(`  table ${t.selector}: wide=${t.wide} scrolls=${t.scrolls} scrollable=${t.scrollable}`);
}
const text = `${lines.join('\n')}\n`;
process.stdout.write(text);
if (outFile) writeFileSync(outFile, text);
process.exit(0);
