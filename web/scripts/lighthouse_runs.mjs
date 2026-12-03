import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const base = (process.argv[2] ?? 'http://127.0.0.1:4174').replace(/\/$/, '');
const routes = (process.argv[3] ?? '/').split(',');
const runs = Number(process.argv[4] ?? 3);
const out = process.env.LIGHTHOUSE_OUT ?? join(web, '..', 'results', 'web_polish', 'lighthouse.txt');
const dir = mkdtempSync(join(tmpdir(), 'linkmap-lh-'));
const lines = [
  `command: node web/scripts/lighthouse_runs.mjs ${process.argv.slice(2).join(' ')}`.trim(),
  `date: ${new Date().toISOString()}`,
  'Lighthouse via npx, default mobile emulation, simulated throttling, headless Chrome, against a local build served by LINKMAP_GZIP=1 node web/scripts/serve.mjs (gzip, no CDN).',
];
for (const route of routes) {
  for (let run = 1; run <= runs; run += 1) {
    const path = join(dir, `run-${run}.json`);
    const load = loadavg()[0].toFixed(1);
    execFileSync('npx', ['--no-install', 'lighthouse', `${base}${route}`, '--quiet', '--chrome-flags=--headless=new', '--output=json', `--output-path=${path}`, '--only-categories=performance,accessibility,best-practices,seo'], { cwd: web, stdio: 'ignore' });
    const report = JSON.parse(readFileSync(path, 'utf8'));
    const score = (key) => Math.round(report.categories[key].score * 100);
    const audit = (key) => report.audits[key].displayValue;
    lines.push(`${route} run ${run}: performance ${score('performance')}, accessibility ${score('accessibility')}, best practices ${score('best-practices')}, SEO ${score('seo')}; FCP ${audit('first-contentful-paint')}, LCP ${audit('largest-contentful-paint')}, CLS ${audit('cumulative-layout-shift')}, TBT ${audit('total-blocking-time')}; machine load average ${load}`);
  }
}
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${lines.join('\n')}\n`);
console.log(lines.join('\n'));
