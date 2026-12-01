import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, 'node_modules', '@relate', 'relate-wasm');
const target = join(root, 'public', 'relate');

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
for (const entry of ['relate.js', 'relate_bg.wasm', 'trap.js', 'snippets']) {
  cpSync(join(source, entry), join(target, entry), { recursive: true });
}
