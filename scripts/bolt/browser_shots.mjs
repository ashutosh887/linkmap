import { spawn } from 'node:child_process';
import { readFileSync, rmSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '../../web/node_modules/playwright/index.mjs';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const store = join(repo, 'linkmap.rl');
const outDir = join(repo, 'assets', 'readme');
const port = 7687;
const password = 'linkmap';
const queries = readFileSync(join(repo, 'scripts', 'bolt', 'browser_queries.cypher'), 'utf8')
  .split(';')
  .map((text) => text.trim())
  .filter(Boolean);
const savedOnly = process.argv.includes('--saved-only');
const names = ['neo4j-browser-chain-07387595', 'neo4j-browser-50-percent-02873779', 'neo4j-browser-designation-01544410'];

const server = spawn('relate', ['serve', '--database', store, '--read-only', '--bolt', String(port), '--auth', `neo4j:${password}`], { stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise((resolve, reject) => {
  let log = '';
  const watch = (chunk) => {
    log += chunk;
    if (log.includes('Bolt enabled')) resolve();
  };
  server.stdout.on('data', watch);
  server.stderr.on('data', watch);
  server.on('exit', (code) => reject(new Error(`relate serve exited ${code}: ${log}`)));
});

const browser = await chromium.launch({ args: ['--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 800 } });
  await page.goto(`https://browser.neo4j.io/?connectURL=${encodeURIComponent(`bolt://neo4j@localhost:${port}`)}`, { waitUntil: 'networkidle' });
  await page.locator('input[type=password]').fill(password);
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await page.getByText('bolt://localhost:7687').first().waitFor();
  await page.getByRole('button', { name: 'Got it' }).click({ timeout: 5000 }).catch(() => {});
  const dismissTips = async () => {
    for (const label of ['Dismiss', 'Got it']) await page.getByRole('button', { name: label }).first().click({ timeout: 1000 }).catch(() => {});
  };
  for (const [index, query] of (savedOnly ? [] : queries.entries())) {
    await page.locator('.cm-content').first().click();
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.press('Delete');
    await page.keyboard.insertText(query);
    await page.keyboard.press('ControlOrMeta+Enter');
    await page.waitForTimeout(5000);
    await dismissTips();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(outDir, `${names[index]}.png`) });
  }
  await page.locator('input[type=file]').first().setInputFiles(join(repo, 'scripts', 'bolt', 'linkmap_saved_queries.csv'));
  await page.getByText('20. ownership_loops_long').waitFor();
  for (const saved of ['6. Set the company: Robinbest (02873779)', '12. ofac_50']) {
    await page.locator(`div[role=group][title="${saved}"]`).click();
    await page.waitForTimeout(1000);
    await dismissTips();
    await page.getByRole('button', { name: 'OK, got it' }).click({ timeout: 1000 }).catch(() => {});
    await page.getByRole('button', { name: 'Run', exact: true }).first().click();
    await page.waitForTimeout(4000);
  }
  await dismissTips();
  await page.screenshot({ path: join(outDir, 'neo4j-browser-saved-queries.png') });
} finally {
  await browser.close();
  server.kill('SIGTERM');
  const token = `${store}.auth-token`;
  if (existsSync(token)) rmSync(token);
}
