import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const results = join(web, '..', 'results');
const QUESTIONS = 'agent_ab_build_set.txt';
const VERDICTS = 'four_regime_verdicts.tsv';
const read = (name) => readFileSync(join(results, name), 'utf8');

const rows = read(VERDICTS).trim().split('\n').map((line) => line.split('\t'));
const header = rows[0];
const today = new Map(rows.slice(1).map((cells) => [cells[0], cells]));
const NOT_REACHED = { ofac: 'not blocked', uk: 'not owned or controlled', eu: 'not owned or controlled' };
const words = (value) => value.replace(/ or controlled$/, '');

const questions = [...read(QUESTIONS).matchAll(/^ {2}(q\d+) (ofac|uk|eu)_verdict(?: \(negative\))? (\S+) .*"value": "([^"]+)"/gm)].map(([, id, regime, number, answer]) => {
  const now = today.get(number)?.[header.indexOf(`${regime}_verdict`)] ?? NOT_REACHED[regime];
  return { id, regime, number, answer, today: now, changed: words(now) !== words(answer) };
});
if (questions.length === 0) throw new Error(`${QUESTIONS} has no verdict questions`);

const data = {
  sources: [`results/${QUESTIONS}`, `results/${VERDICTS}`],
  verdictQuestions: questions.length,
  changed: questions.filter((question) => question.changed).map(({ id, regime, number, answer, today: now }) => ({ id, regime, number, answer, today: now })),
};
writeFileSync(join(web, 'src', 'data', 'ab_store.json'), `${JSON.stringify(data, null, 1)}\n`);
console.log(`${data.changed.length} of ${data.verdictQuestions} verdict questions have a different answer today: ${data.changed.map((question) => question.id).join(', ')}`);
