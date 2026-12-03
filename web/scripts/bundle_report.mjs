import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(web, '..', 'results', 'web_polish', 'bundle.txt');
const kb = (bytes) => `${(bytes / 1000).toFixed(1)} kB`;

const measure = (label, env) => {
  const dir = mkdtempSync(join(tmpdir(), 'linkmap-bundle-'));
  execFileSync('npx', ['vite', 'build', '--outDir', dir, '--emptyOutDir', '--logLevel', 'error'], { cwd: web, env: { ...process.env, ...env }, stdio: 'inherit' });
  const assets = join(dir, 'assets');
  const files = readdirSync(assets).filter((file) => file.endsWith('.js'));
  const main = files.find((file) => /^index-.*\.js$/.test(file));
  const bytes = readFileSync(join(assets, main));
  const total = files.reduce((sum, file) => sum + readFileSync(join(assets, file)).length, 0);
  rmSync(dir, { recursive: true, force: true });
  return `${label}: main chunk ${kb(bytes.length)} (gzip ${kb(gzipSync(bytes).length)}), ${files.length} JS files, all JS ${kb(total)}`;
};

const lines = [
  'command: node web/scripts/bundle_report.mjs',
  `date: ${new Date().toISOString().slice(0, 10)}`,
  measure('results text inlined at runtime (LINKMAP_MEASURED_INLINE=off)', { LINKMAP_MEASURED_INLINE: 'off' }),
  measure('numbers evaluated at build time (default)', {}),
];
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${lines.join('\n')}\n`);
console.log(lines.join('\n'));
