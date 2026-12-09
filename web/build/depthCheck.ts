import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { INCOMPLETE_DEPTH, REGIME_DEPTH } from '../src/engine/depth';

const CLOSURE = (types: string) => new RegExp(`\\(target\\)<-\\[:${types}\\*1\\.\\.(\\d+)\\]-\\(up:Company\\)`);

const QUERY_BOUNDS = [
  { name: 'OFAC', file: 'ofac_50.cypher', pattern: CLOSURE('OWNS'), aboveClosure: 1, stated: REGIME_DEPTH.OFAC },
  { name: 'UK', file: 'uk_owned_or_controlled.cypher', pattern: /\(blocker\)-\[:OWNS\|CONTROLS\*1\.\.(\d+)\]->\(target\)/, aboveClosure: 0, stated: REGIME_DEPTH.UK },
  { name: 'EU', file: 'eu_owned_or_controlled.cypher', pattern: CLOSURE('OWNS\\|CONTROLS'), aboveClosure: 1, stated: REGIME_DEPTH.EU },
  { name: 'INCOMPLETE', file: 'incomplete_branches.cypher', pattern: /<-\[:OWNS\*1\.\.(\d+)\]-/, aboveClosure: 0, stated: INCOMPLETE_DEPTH },
];

export const queryDepthMismatches = (queriesDir: string): string[] =>
  QUERY_BOUNDS.flatMap(({ name, file, pattern, aboveClosure, stated }) => {
    const found = readFileSync(join(queriesDir, file), 'utf8').match(pattern);
    if (!found) return [`${name}: no hop bound found in queries/${file}`];
    const bound = Number(found[1]) + aboveClosure;
    return bound === stated ? [] : [`${name}: queries/${file} walks ${bound} hops, web/src/engine/depth.ts says ${stated}`];
  });

export function depthCheck(queriesDir: string): Plugin {
  return {
    name: 'linkmap-depth-check',
    buildStart() {
      const mismatches = queryDepthMismatches(queriesDir);
      if (mismatches.length) this.error(`Hop bounds on the page disagree with the queries:\n${mismatches.join('\n')}`);
    },
  };
}
