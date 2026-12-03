import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../../', import.meta.url).pathname;
const ignoreFile = join(root, '.vercelignore');
if (!existsSync(ignoreFile)) {
  console.log('vercelignore_check: no .vercelignore here, skipped');
  process.exit(0);
}
const allowed = new Set(readFileSync(ignoreFile, 'utf8').split('\n').filter((l) => l.startsWith('!results/')).map((l) => l.slice(1).trim()));

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const imported = new Set();
for (const file of walk(join(root, 'web/src'))) {
  for (const match of readFileSync(file, 'utf8').matchAll(/(?:from|import\()\s*['"][^'"]*?(results\/[^'"?]+)/g)) imported.add(match[1]);
}

const blocked = [...imported].filter((path) => !allowed.has(path)).sort();
if (blocked.length) {
  console.error(`vercelignore_check: ${blocked.length} results files are imported but not shipped to Vercel:`);
  for (const path of blocked) console.error(`  !${path}`);
  process.exit(1);
}
console.log(`vercelignore_check: ${imported.size} imported results files, all shipped`);
