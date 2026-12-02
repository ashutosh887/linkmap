import { spawn } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import neo4j from 'neo4j-driver';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const store = join(repo, 'linkmap.rl');
const tokenFile = `${store}.auth-token`;
const port = Number(process.argv[2] ?? 7699);
const lines = [];
const note = (text) => {
  lines.push(text);
  console.log(text);
};

const server = spawn('relate', ['serve', '--database', store, '--read-only', '--bolt', String(port)], { stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
const ready = new Promise((resolve, reject) => {
  const watch = (chunk) => {
    log += chunk;
    if (log.includes('Bolt enabled')) resolve();
  };
  server.stdout.on('data', watch);
  server.stderr.on('data', watch);
  server.on('exit', (code) => reject(new Error(`relate serve exited ${code}: ${log}`)));
});
const started = Date.now();
await ready;
note(`relate serve --bolt ready in ${((Date.now() - started) / 1000).toFixed(1)} s`);
const token = log.match(/generated token for user relate: (\w+)/)?.[1] ?? readFileSync(tokenFile, 'utf8').trim();
const driver = neo4j.driver(`bolt://127.0.0.1:${port}`, neo4j.auth.basic('relate', token));
const session = driver.session();
const show = (value) => (neo4j.isInt(value) ? value.toNumber() : value);
try {
  const info = await driver.getServerInfo();
  note(`driver: neo4j-driver (JavaScript), server agent: ${info.agent}, protocol ${info.protocolVersion}`);
  const counts = await session.run('MATCH (n) RETURN labels(n)[0] AS label, count(*) AS n ORDER BY label');
  for (const record of counts.records) note(`nodes ${record.get('label')}: ${show(record.get('n'))}`);
  const query = readFileSync(join(repo, 'queries', 'owners_on_designation_date.cypher'), 'utf8');
  const memo = await session.run(query, { number: '01544410' });
  for (const record of memo.records) {
    note(`01544410 designated party: ${record.get('designated_party')}, designated ${record.get('designated_on')}, ${record.get('strength')}`);
    for (const owner of record.get('owners').filter(Boolean)) {
      note(`  owner ${owner.name} ${show(owner.shares_lo)}-${show(owner.shares_hi)}% notified ${owner.notified_on} ceased ${owner.ceased_on ?? 'still held'}`);
    }
  }
} finally {
  await session.close();
  await driver.close();
  server.kill('SIGTERM');
  if (existsSync(tokenFile)) rmSync(tokenFile);
}
writeFileSync(join(repo, 'results', 'bolt_check.txt'), `${lines.join('\n')}\n`);
