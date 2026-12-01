import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(web, '..');
const outFile = join(repo, 'results', 'browser_spike.txt');
const SAMPLE_COMPANY = '00186222';
const TIMEOUT_MS = Number(process.env.SPIKE_TIMEOUT_MS ?? 1500000);
const lines = [];
const note = (text) => { lines.push(text); console.log(text); };

const residentKilobytes = (marker) => {
  const table = execFileSync('ps', ['-axo', 'pid=,ppid=,rss=,command='], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const processes = table.split('\n').filter(Boolean).map((row) => {
    const [pid, ppid, rss, ...command] = row.trim().split(/\s+/);
    return { pid, ppid, rss: Number(rss), command: command.join(' ') };
  });
  const included = new Set(processes.filter((entry) => entry.command.includes(marker)).map((entry) => entry.pid));
  let grew = true;
  while (grew) {
    grew = false;
    for (const entry of processes) {
      if (!included.has(entry.pid) && included.has(entry.ppid)) { included.add(entry.pid); grew = true; }
    }
  }
  return processes.filter((entry) => included.has(entry.pid)).reduce((sum, entry) => sum + entry.rss, 0);
};

const configurations = [
  { label: 'web subset, first visit, OPFS', data: 'linkmap-web.json.gz', store: 'opfs', persist: 'web' },
  { label: 'web subset, second visit, OPFS copy reused', data: 'linkmap-web.json.gz', store: 'opfs', persist: 'web' },
  { label: 'web subset, in memory', data: 'linkmap-web.json.gz', store: 'memory' },
  { label: 'full store, in memory', data: 'spike-data/linkmap-full.json.gz', store: 'memory', optional: true },
];

const server = await serve([['/spike-data/', join(repo, 'data', 'spike')], ['/', join(web, 'dist')]]);
const base = `http://127.0.0.1:${server.address().port}/`;
const profiles = {};
let chromiumVersion = '';

note(`date: ${new Date().toISOString()}`);
note(`host: ${process.platform} ${process.arch}, ${execFileSync('sysctl', ['-n', 'hw.memsize'], { encoding: 'utf8' }).trim()} bytes RAM`);
for (const [name, file] of [['linkmap.rl', join(repo, 'linkmap.rl')], ['linkmap-web.rl', join(web, 'public', 'linkmap-web.rl')], ['linkmap-web.json.gz', join(web, 'public', 'linkmap-web.json.gz')], ['linkmap-full.json.gz', join(repo, 'data', 'spike', 'linkmap-full.json.gz')]]) {
  note(`file ${name} bytes: ${existsSync(file) ? statSync(file).size : 'absent'}`);
}

for (const configuration of configurations) {
  if (configuration.optional && !existsSync(join(repo, 'data', 'spike', 'linkmap-full.json.gz'))) {
    note(`${configuration.label}: skipped, data/spike/linkmap-full.json.gz absent`);
    continue;
  }
  const profile = configuration.persist && profiles[configuration.persist] ? profiles[configuration.persist] : mkdtempSync(join(tmpdir(), 'linkmap-spike-'));
  if (configuration.persist) profiles[configuration.persist] = profile;
  const context = await chromium.launchPersistentContext(profile, { headless: true });
  chromiumVersion = context.browser()?.version() ?? chromiumVersion;
  const page = await context.newPage();
  let peak = 0;
  const sampler = setInterval(() => { peak = Math.max(peak, residentKilobytes(profile)); }, 250);
  const crashes = [];
  page.on('crash', () => crashes.push('page crashed'));
  page.on('pageerror', (error) => crashes.push(`pageerror: ${error.message}`));
  const query = new URLSearchParams({ company: SAMPLE_COMPANY, store: configuration.store, data: new URL(configuration.data, base).href });
  const started = Date.now();
  let outcome;
  try {
    await page.goto(`${base}?${query}`);
    await page.waitForFunction(() => window.__linkmap?.ready || window.__linkmap?.error, null, { timeout: TIMEOUT_MS, polling: 500 });
    outcome = await page.evaluate(() => JSON.parse(JSON.stringify(window.__linkmap)));
  } catch (error) {
    outcome = { error: `${error.message.split('\n')[0]}`, crashes };
  }
  clearInterval(sampler);
  peak = Math.max(peak, residentKilobytes(profile));
  note(`--- ${configuration.label}`);
  note(`wall seconds until memo shown: ${((Date.now() - started) / 1000).toFixed(1)}`);
  note(`browser peak resident memory (all processes of this profile) MB: ${(peak / 1024).toFixed(0)}`);
  if (outcome.error) note(`error: ${outcome.error}`);
  if (crashes.length) note(`events: ${crashes.join('; ')}`);
  if (outcome.load) {
    const load = outcome.load;
    note(`backing: ${load.backing}; cached: ${load.cached}`);
    note(`engine start ms: ${load.engineMs.toFixed(0)}`);
    if (!load.cached) {
      note(`fetch+gunzip ms: ${load.fetchMs.toFixed(0)}; JSON.parse ms: ${load.parseMs.toFixed(0)}; UNWIND import ms: ${load.importMs.toFixed(0)}; json chars: ${load.jsonBytes}`);
    }
    note(`total load ms: ${load.totalMs.toFixed(0)}`);
    note(`wasm linear memory MB: ${(load.wasmMemoryBytes / 1048576).toFixed(0)}`);
    note(`nodes: ${JSON.stringify(load.counts.nodes)}`);
    note(`relationships: ${JSON.stringify(load.counts.relationships)}`);
  }
  if (outcome.lastMemoMs !== undefined) note(`memo ${SAMPLE_COMPANY}: wall ms ${outcome.lastMemoMs.toFixed(0)}, sum of query ms ${outcome.lastMemoQueryMs.toFixed(0)}`);
  await context.close();
  if (!configuration.persist) rmSync(profile, { recursive: true, force: true });
}
note(`chromium: ${chromiumVersion}`);
for (const profile of Object.values(profiles)) rmSync(profile, { recursive: true, force: true });
server.close();
writeFileSync(outFile, `${lines.join('\n')}\n`);
