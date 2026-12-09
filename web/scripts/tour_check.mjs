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
const companies = (option('--companies', `${demoCompany},01965149`)).split(',');
const viewports = option('--viewports', '390x844,1280x800').split(',').map((size) => size.split('x').map(Number));

const lines = [];
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed += 1;
  lines.push(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` | ${detail}` : ''}`);
};

const geometry = () => {
  const rect = (element) => {
    if (!element) return null;
    const r = element.getBoundingClientRect();
    return { top: r.top, left: r.left, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  };
  const tour = document.querySelector('[data-testid="tour"]');
  const card = tour?.querySelector('[role="dialog"]');
  const header = document.querySelector('header');
  const title = card?.querySelector('#tour-title')?.textContent ?? '';
  const target = window.__tourTargets?.[title] ? document.querySelector(window.__tourTargets[title]) : null;
  const clipped = [...(card?.querySelectorAll('h2, p, button') ?? [])].filter((node) => node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1).map((node) => node.textContent?.slice(0, 30));
  const below = card ? document.elementsFromPoint(Math.min(window.innerWidth - 2, card.getBoundingClientRect().left + 8), Math.min(window.innerHeight - 2, Math.max(1, card.getBoundingClientRect().top + 8)))[0] : null;
  return {
    vw: window.innerWidth,
    vh: window.innerHeight,
    scrollX: document.documentElement.scrollWidth - window.innerWidth,
    title,
    counter: card?.querySelector('[aria-live]')?.textContent ?? '',
    card: rect(card),
    box: rect(tour?.querySelector('[data-testid="tour-highlight"]')),
    target: rect(target),
    header: rect(header),
    focus: document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.tagName,
    focusInCard: !!card?.contains(document.activeElement),
    clipped,
    cardOnTop: !!(card && below && card.contains(below)),
  };
};

const within = (r, g) => r && r.top >= -0.5 && r.left >= -0.5 && r.right <= g.vw + 0.5 && r.bottom <= g.vh + 0.5;
const overlap = (a, b) => a && b && Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
const settle = async (page) => {
  let last = '';
  for (let i = 0; i < 30; i += 1) {
    await page.waitForTimeout(120);
    const now = JSON.stringify(await page.evaluate(() => [window.scrollY, document.querySelector('[data-testid="tour-highlight"]')?.getAttribute('style'), document.querySelector('[data-testid="tour"] [role="dialog"]')?.getAttribute('style')]));
    if (now === last) return;
    last = now;
  }
};


const motions = option('--motion', 'smooth,reduce').split(',').filter(Boolean);
const strip = option('--strip', null);
const framesOnly = args.includes('--frames-only');

const recorder = () => {
  window.__frames = [];
  const tick = () => {
    const card = document.querySelector('[data-testid="tour"] [role="dialog"]');
    const light = document.querySelector('[data-testid="tour-highlight"]');
    const r = card?.getBoundingClientRect();
    const h = light?.getBoundingClientRect();
    window.__frames.push({
      t: Math.round(performance.now()),
      y: Math.round(window.scrollY),
      vw: window.innerWidth,
      vh: window.innerHeight,
      card: r ? [r.left, r.top, r.right, r.bottom].map(Math.round) : null,
      opacity: card ? Number(getComputedStyle(card).opacity) : 0,
      title: card?.querySelector('#tour-title')?.textContent ?? '',
      light: h ? [h.left, h.top, h.right, h.bottom].map(Math.round) : null,
    });
    if (window.__frames.length > 4000) window.__frames.splice(0, 1000);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

const sameRect = (a, b) => !!a && !!b && a.every((value, index) => Math.abs(value - b[index]) <= 1);

const recordUntilSettled = async (page, action, reset = true) => {
  if (reset) await page.evaluate(() => { window.__frames = []; });
  await action();
  const started = Date.now();
  while (Date.now() - started < 6000) {
    await page.waitForTimeout(100);
    const done = await page.evaluate(() => {
      const tail = window.__frames.slice(-20);
      if (tail.length < 20) return false;
      return tail.every((frame) => frame.opacity === 1 && frame.card && JSON.stringify([frame.card, frame.light, frame.y]) === JSON.stringify([tail[0].card, tail[0].light, tail[0].y]));
    });
    if (done) break;
  }
  return page.evaluate(() => window.__frames.slice());
};

const judgeFrames = (name, frames, fresh) => {
  const visible = frames.filter((frame) => frame.card && frame.opacity > 0.02);
  const final = frames.at(-1);
  if (!final?.card || !visible.length) {
    check(`${name} settles with a visible card`, false, `${frames.length} frames`);
    return;
  }
  const old = fresh ? null : visible[0].title !== final.title ? visible[0] : null;
  const corner = (frame) => Math.abs(frame.card[2] - (frame.vw - 24)) <= 1 && Math.abs(frame.card[3] - (frame.vh - 24)) <= 1;
  const cornered = visible.filter((frame) => corner(frame) && !sameRect(frame.card, final.card) && !(old && sameRect(frame.card, old.card)));
  const stray = visible.filter((frame) => frame.title === final.title ? !sameRect(frame.card, final.card) : !(old && frame.title === old.title && sameRect(frame.card, old.card)));
  const runs = visible.reduce((count, frame, index) => count + (index === 0 || !sameRect(frame.card, visible[index - 1].card) ? 1 : 0), 0);
  const bare = final.light ? visible.filter((frame) => frame.title === final.title && !sameRect(frame.light, final.light)) : [];
  const travelled = new Set(frames.map((frame) => frame.y)).size;
  check(`${name} card never at a corner fallback`, cornered.length === 0, `${cornered.length} of ${frames.length} frames`);
  check(`${name} card shown only at its final place`, stray.length === 0, stray.slice(0, 3).map((frame) => `${frame.title}@${frame.card.join(',')}`).join(' ; ') || `final ${final.card.join(',')}`);
  check(`${name} card moves at most once`, runs <= (old ? 2 : 1), `${runs} positions over ${visible.length} visible frames, ${frames.length} frames, ${travelled} scroll positions`);
  check(`${name} highlight shown only at its final place`, bare.length === 0, `${bare.length} frames`);
};

const runFrameChecks = async (width, height, motion) => {
  const tag = `${width}x${height} ${motion}:`;
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: motion === 'reduce' ? 'reduce' : 'no-preference' });
  const page = await context.newPage();
  await page.addInitScript(recorder);
  await page.goto(`${base}/screen/${demoCompany}?tour=1`);
  const opened = await page.locator('[data-testid="tour"]').waitFor({ timeout: 120000 }).then(() => true, () => false);
  check(`${tag} tour opens`, opened);
  if (!opened) return context.close();
  const firstFrames = await recordUntilSettled(page, async () => {}, false);
  judgeFrames(`${tag} first open`, firstFrames.filter((frame) => frame.card), true);
  const total = Number((await page.locator('[data-testid="tour"] [aria-live]').innerText()).match(/of (\d+)/)?.[1] ?? 0);
  for (let index = 1; index < total; index += 1) {
    const frames = await recordUntilSettled(page, () => page.keyboard.press('ArrowRight'));
    judgeFrames(`${tag} Next to step ${index + 1}`, frames, false);
  }
  for (let index = total; index > total - 2; index -= 1) {
    const frames = await recordUntilSettled(page, () => page.keyboard.press('ArrowLeft'));
    judgeFrames(`${tag} Back to step ${index - 1}`, frames, false);
  }
  const frames = await recordUntilSettled(page, () => page.setViewportSize({ width: height, height: width }));
  judgeFrames(`${tag} rotate to ${height}x${width}`, frames.filter((frame) => frame.vw === height), true);
  await context.close();
};

const recordStrip = async (width, height, directory) => {
  const context = await browser.newContext({ viewport: { width, height } });
  const page = await context.newPage();
  await page.goto(`${base}/screen/${demoCompany}?tour=1`);
  await page.locator('[data-testid="tour"]').waitFor({ timeout: 120000 });
  await page.waitForTimeout(2000);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(2000);
  await page.keyboard.press('ArrowRight');
  const started = Date.now();
  const frames = [];
  while (Date.now() - started < 1400) {
    frames.push({ at: Date.now() - started, image: (await page.screenshot({ scale: 'css' })).toString('base64') });
  }
  const strip = await context.newPage();
  const columns = width > 600 ? 4 : 8;
  const tile = width > 600 ? 400 : 190;
  await strip.setViewportSize({ width: columns * (tile + 8) + 8, height: 600 });
  await strip.setContent(`<body style="margin:0;padding:4px;background:#fff;font:12px system-ui;display:grid;grid-template-columns:repeat(${columns},${tile}px);gap:8px">${frames.map((frame) => `<figure style="margin:0"><img style="width:${tile}px;display:block;border:1px solid #ccc" src="data:image/png;base64,${frame.image}"><figcaption>${frame.at} ms</figcaption></figure>`).join('')}</body>`);
  await strip.screenshot({ path: join(directory, `strip-${width}.png`), fullPage: true });
  await context.close();
};

const server = await serve([['/', dist]], port);
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const { TOUR_STEPS } = await import(join(web, 'src', 'tour', 'steps.ts')).catch(() => ({ TOUR_STEPS: null }));

try {
  for (const [width, height] of framesOnly ? [] : viewports) {
    for (const company of companies) {
      const tag = `${width} ${company}:`;
      const context = await browser.newContext({ viewport: { width, height } });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript((steps) => { window.__tourTargets = steps; }, Object.fromEntries((TOUR_STEPS ?? []).map((step) => [step.title, step.target])));
      const started = Date.now();
      await page.goto(`${base}/screen/${company}?tour=1`);
      const opened = await page.locator('[data-testid="tour"]').waitFor({ timeout: 120000 }).then(() => true, () => false);
      check(`${tag} tour opens from ?tour=1`, opened, `${Date.now() - started} ms`);
      if (!opened) { await context.close(); continue; }
      const total = Number((await page.locator('[data-testid="tour"] [aria-live]').innerText()).match(/of (\d+)/)?.[1] ?? 0);
      const present = await page.evaluate((targets) => Object.values(targets).filter((selector) => document.querySelector(selector)).length, Object.fromEntries((TOUR_STEPS ?? []).map((step) => [step.title, step.target])));
      check(`${tag} tour counts every target on the page`, total === present, `${total} steps, ${present} targets present after open`);
      for (let index = 0; index < total; index += 1) {
        await settle(page);
        const g = await page.evaluate(geometry);
        const name = `${tag} step ${index + 1} "${g.title}"`;
        if (shots) await page.screenshot({ path: join(shots, `tour-${width}-${company}-${index + 1}.png`) });
        check(`${name} card inside the viewport`, within(g.card, g), JSON.stringify(g.card));
        check(`${name} card clear of the header`, !g.header || g.card.top >= g.header.bottom - 0.5, `card ${Math.round(g.card.top)} header ${Math.round(g.header?.bottom ?? 0)}`);
        check(`${name} card is on top`, g.cardOnTop);
        check(`${name} text not clipped`, g.clipped.length === 0, g.clipped.join(', '));
        check(`${name} highlight shown`, !!g.box, g.target ? `target ${Math.round(g.target.top)}..${Math.round(g.target.bottom)}` : 'no target');
        if (g.box) {
          check(`${name} highlight inside the viewport`, within(g.box, g), JSON.stringify(g.box));
          check(`${name} highlight below the header`, !g.header || g.box.top >= g.header.bottom - 0.5, `box ${Math.round(g.box.top)} header ${Math.round(g.header?.bottom ?? 0)}`);
          check(`${name} highlight covers the target`, (overlap(g.box, g.target) ?? 0) > 0, `${JSON.stringify(g.box)} vs ${JSON.stringify(g.target)}`);
          check(`${name} card does not cover the highlight`, (overlap(g.box, g.card) ?? 0) < 4, `overlap ${Math.round(overlap(g.box, g.card) ?? 0)} px2`);
          const shownHeight = Math.min(g.target.bottom, g.box.bottom) - Math.max(g.target.top, g.box.top);
          check(`${name} target start is shown`, g.target.top >= g.box.top - 8 && shownHeight >= Math.min(g.target.height, 80), `target top ${Math.round(g.target.top)} box top ${Math.round(g.box.top)} shown ${Math.round(shownHeight)}`);
        }
        check(`${name} focus in the card`, g.focusInCard, String(g.focus));
        check(`${name} no horizontal scroll`, g.scrollX <= 0, String(g.scrollX));
        check(`${name} counter reads step ${index + 1}`, g.counter.includes(`Step ${index + 1} of ${total}`), g.counter);
        if (index === 0) {
          await page.locator('#tour-body').click();
          await page.keyboard.press('ArrowRight');
          await settle(page);
          check(`${name} keys work after clicking the card text`, (await page.evaluate(geometry)).counter.includes('Step 2 of'));
          await page.keyboard.press('ArrowLeft');
          await settle(page);
          await page.locator('[data-testid="tour-next"]').focus();
        }
        if (index === 1) {
          await page.keyboard.press('ArrowLeft');
          await settle(page);
          check(`${name} ArrowLeft goes back`, (await page.evaluate(geometry)).counter.includes('Step 1 of'));
          await page.keyboard.press('ArrowRight');
          await settle(page);
          check(`${name} ArrowRight goes forward`, (await page.evaluate(geometry)).counter.includes('Step 2 of'));
          const order = [];
          for (let tab = 0; tab < 6; tab += 1) {
            await page.keyboard.press('Tab');
            order.push(await page.evaluate(() => !!document.querySelector('[data-testid="tour"] [role="dialog"]')?.contains(document.activeElement)));
          }
          check(`${name} Tab stays in the card`, order.every(Boolean), order.join(','));
          for (let tab = 0; tab < 6; tab += 1) await page.keyboard.press('Shift+Tab');
          check(`${name} Shift+Tab stays in the card`, await page.evaluate(() => !!document.querySelector('[data-testid="tour"] [role="dialog"]')?.contains(document.activeElement)));
          await page.locator('[data-testid="tour-next"]').focus();
        }
        if (index < total - 1) await page.keyboard.press('ArrowRight');
      }
      const scrollBefore = await page.evaluate(() => window.scrollY);
      await page.mouse.wheel(0, 600);
      await page.waitForTimeout(300);
      const scrollAfter = await page.evaluate(() => window.scrollY);
      check(`${tag} page does not scroll under the open tour`, scrollAfter === scrollBefore, `${scrollBefore} -> ${scrollAfter}`);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
      check(`${tag} Escape closes`, (await page.locator('[data-testid="tour"]').count()) === 0);
      check(`${tag} scroll restored after close`, await page.evaluate(() => getComputedStyle(document.documentElement).overflow !== 'hidden' && getComputedStyle(document.body).overflow !== 'hidden'));
      const launcher = page.locator('[data-testid="tour-start"]').first();
      check(`${tag} launcher visible after close`, await launcher.isVisible().catch(() => false));
      const launcherBox = await launcher.boundingBox();
      check(`${tag} launcher tap target at least 44 px`, !!launcherBox && launcherBox.height >= 44 && launcherBox.width >= 44, JSON.stringify(launcherBox));
      await launcher.click();
      check(`${tag} launcher reopens the tour`, await page.locator('[data-testid="tour"]').waitFor({ timeout: 5000 }).then(() => true, () => false));
      await page.evaluate(() => document.querySelector('#run-cypher')?.remove());
      await page.evaluate(() => document.querySelector('#loops')?.remove());
      for (let index = 0; index < total + 1; index += 1) {
        if ((await page.locator('[data-testid="tour"]').count()) === 0) break;
        await page.keyboard.press('ArrowRight');
        await page.waitForTimeout(150);
      }
      check(`${tag} tour survives targets removed mid-tour and closes at the end`, (await page.locator('[data-testid="tour"]').count()) === 0 && errors.length === 0, errors.join(' / '));
      await context.close();
    }
  }

  for (const [width, height] of framesOnly ? [] : viewports) {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    await page.goto(`${base}/`);
    const link = page.locator('[data-testid="tour-start"]').first();
    await link.waitFor({ timeout: 30000 });
    const box = await link.boundingBox();
    check(`${width} landing tour link at least 44 px tall`, !!box && box.height >= 44, JSON.stringify(box));
    await link.click();
    const opened = await page.locator('[data-testid="tour"]').waitFor({ timeout: 120000 }).then(() => true, () => false);
    check(`${width} landing link opens the tour`, opened);
    if (opened) {
      await settle(page);
      if (shots) await page.screenshot({ path: join(shots, `tour-${width}-from-landing.png`) });
      const g = await page.evaluate(geometry);
      check(`${width} landing tour first step highlighted`, !!g.box && within(g.card, g), JSON.stringify({ box: g.box, card: g.card }));
    }
    await context.close();
  }
  for (const motion of motions) {
    for (const [width, height] of viewports) await runFrameChecks(width, height, motion);
  }
  if (strip) {
    mkdirSync(strip, { recursive: true });
    for (const [width, height] of [[390, 844], [1280, 800]]) await recordStrip(width, height, strip);
  }
} finally {
  await browser.close();
  server.close();
}

const report = [`LinkMap tour check, ${new Date().toISOString()}`, `dist ${dist}`, '', ...lines, '', `${lines.length - failed} of ${lines.length} passed, ${failed} failed`, ''].join('\n');
if (out) {
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, report);
}
process.stdout.write(report.split('\n').filter((line) => !line.startsWith('PASS')).join('\n'));
process.exit(failed ? 1 : 0);
