import { readFileSync, writeSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = join(root, 'web', 'node_modules', '@relate', 'relate-wasm');
const { initSync, RelateDb } = await import(pathToFileURL(join(pkg, 'relate.js')).href);
const { isWasmTrap } = await import(pathToFileURL(join(pkg, 'trap.js')).href);
const exports = initSync({ module: readFileSync(join(pkg, 'relate_bg.wasm')) });

const [jobFile, startArg] = process.argv.slice(2);
const job = JSON.parse(readFileSync(jobFile, 'utf8'));
const start = Number(startArg ?? 0);

function emit(record) {
  writeSync(1, JSON.stringify(record) + '\n');
}

function memoryBytes() {
  return exports.memory.buffer.byteLength;
}

function load() {
  const db = new RelateDb();
  for (const step of job.setup) {
    const envelope = JSON.parse(db.execute(step.stmt, step.paramsJson ?? null));
    if (envelope.error) {
      emit({ setupError: envelope.error, stmt: step.stmt.slice(0, 200) });
      process.exit(4);
    }
  }
  return db;
}

let db = load();
emit({ ready: true, memoryBytes: memoryBytes() });
for (let i = start; i < job.tests.length; i += 1) {
  const test = job.tests[i];
  emit({ begin: i });
  const started = performance.now();
  try {
    const raw = db.execute(test.stmt, test.paramsJson ?? null);
    emit({ idx: i, raw, ms: performance.now() - started, memoryBytes: memoryBytes() });
  } catch (error) {
    emit({ idx: i, thrown: String(error && error.message ? error.message : error), trap: isWasmTrap(error), name: error && error.name, ms: performance.now() - started, memoryBytes: memoryBytes() });
    process.exit(3);
  }
  if (test.write) {
    db.free();
    db = load();
  }
}
emit({ done: true });
