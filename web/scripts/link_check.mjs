import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(web, '..');
const tracked = new Set(execFileSync('git', ['ls-files'], { cwd: repo, encoding: 'utf8' }).split('\n'));
const routes = new Set(['/', '/screen', '/portfolio', '/what-if', '/how-it-works', '/results', '/cases', '/judges']);
const isRoute = (target) => {
  const path = target.split('#')[0].split('?')[0];
  return routes.has(path) || /^\/screen\/[0-9A-Z]{8}$/.test(path);
};
const files = readdirSync(join(web, 'src', 'content')).filter((name) => name.endsWith('.ts'));
const repoPaths = new Set();
for (const name of files) {
  const text = readFileSync(join(web, 'src', 'content', name), 'utf8');
  for (const match of text.matchAll(/(?:script|file|source): '([^']+)'/g)) repoPaths.add(match[1]);
  for (const match of text.matchAll(/to: '([^']+)'/g)) if (!isRoute(match[1])) repoPaths.add(`route ${match[1]}`);
}
const lines = [];
let failed = 0;
for (const path of [...repoPaths].sort()) {
  const ok = path.startsWith('route ') ? false : tracked.has(path);
  if (!ok) failed += 1;
  lines.push(`${ok ? 'PASS' : 'FAIL'} ${path}${ok ? '' : path.startsWith('route ') ? ' (no such page)' : ' (not tracked in git, so the GitHub link 404s)'}`);
}
lines.push(`${repoPaths.size - failed} of ${repoPaths.size} linked repo paths and routes exist`);
console.log(lines.join('\n'));
writeFileSync(join(repo, 'results', 'web_link_check.txt'), `${lines.join('\n')}\n`);
process.exit(failed ? 1 : 0);
