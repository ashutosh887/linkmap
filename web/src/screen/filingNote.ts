import { SOURCES, type StatementName } from '@/engine/memo';
import type { Memo, StoreInfo } from '@/engine/types';
import { site } from '@/content';
import { band } from '@/lib/format';
import type { Ruling, Rulings } from './rulingModel';

const REGISTER = 'https://find-and-update.company-information.service.gov.uk/company/';
const UK_NUMBER = /^(\d{8}|[A-Z]{2}\d{6})$/;
const DRAWING_ONLY: StatementName[] = ['graph_edges'];

export const pscUrl = (number: string) => `${REGISTER}${encodeURIComponent(number)}/persons-with-significant-control`;

const regimeLine = (label: string, ruling: Ruling) =>
  `- ${label}: ${ruling.word}. ${ruling.description.headline}${ruling.caveat ? ` ${ruling.caveat}` : ''}`;

const chainLine = (path: string[], lo: number[], hi: number[], total: string) => {
  const steps = path.map((name, index) => (index === 0 ? name : `-[${band(lo[index - 1] ?? 0, hi[index - 1] ?? 0)}]-> ${name}`));
  return `    ${steps.join(' ')} (chain ${total})`;
};

export function registerNumbers(memo: Memo): string[] {
  const numbers = new Set<string>([memo.number]);
  for (const edge of memo.edges) {
    for (const [id, type] of [[edge.from_id, edge.from_type], [edge.to_id, edge.to_type]] as const) {
      if (type === 'Company' && UK_NUMBER.test(String(id))) numbers.add(String(id));
    }
  }
  for (const owner of memo.owners) {
    if (owner.type === 'Company' && UK_NUMBER.test(owner.ownerId)) numbers.add(owner.ownerId);
  }
  return [...numbers];
}

export function citedStatements(memo: Memo): string[] {
  return (Object.keys(memo.timings) as StatementName[])
    .filter((name) => !DRAWING_ONLY.includes(name) && SOURCES[name])
    .map((name) => `${name} (${SOURCES[name]})`);
}

export function buildFilingNote(memo: Memo, rulings: Rulings, info: StoreInfo, link: string): string {
  const name = memo.company?.name ?? 'Name not in the register snapshot';
  const owners = memo.owners.filter((owner) => owner.chains.length > 0);
  const chainLines = owners.length
    ? owners.flatMap((owner) => [
      `- ${owner.name} (${owner.type}), ${band(owner.lo, owner.hi)} in total, ${owner.verdict}`,
      ...owner.chains.map((chain) => chainLine(chain.path, chain.lo_stakes, chain.hi_stakes, band(chain.chain_lo, chain.chain_hi))),
    ])
    : ['- The ownership statements return no chain of share stakes for this company.'];
  const lines = [
    'LinkMap filing note',
    `Company: ${name} (${memo.number})`,
    `Memo: ${link}`,
    `Register snapshot: ${info.snapshot_date}; store ${info.path}, sha256 ${info.sha256}`,
    '',
    'Result under each regime',
    regimeLine('OFAC 50% rule', rulings.ofac),
    regimeLine('UK owned or controlled', rulings.uk),
    regimeLine('EU owned or controlled', rulings.eu),
    regimeLine('UN', rulings.un),
    `Summary: ${rulings.summary}`,
    ...rulings.finding.map((line) => `- ${line.replaceAll('\u2011', '-')}`),
    '',
    'Ownership chain',
    ...chainLines,
    '',
    'Register pages',
    ...registerNumbers(memo).map((number) => `- ${pscUrl(number)}`),
    '',
    'Cypher statements cited',
    ...citedStatements(memo).map((statement) => `- ${statement}`),
    '',
    site.disclaimer,
  ];
  return `${lines.join('\n')}\n`;
}
