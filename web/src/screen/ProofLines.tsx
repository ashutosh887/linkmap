import proof from '@/data/proof.json';
import { formatCompanyName } from '@/lib/companyName';

interface Deciding {
  kind: string;
  company?: string;
  entry?: string;
}

interface Proof {
  records: number;
  deciding: Deciding[];
  live: { hops: number; matching: number; intact: boolean; listed: { party: string; still: boolean }[] };
}

const companies: Record<string, Proof> = proof.companies;

const shortDate = (iso: string): string =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

const joinAll = (items: string[]): string =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

const plural = (count: number, one: string, many: string): string => (count === 1 ? one : many);

const decidingList = (deciding: Deciding[]): string => {
  const statements = deciding.flatMap((fact) => (fact.kind === 'psc' && fact.company ? [fact.company] : []));
  const entries = deciding.flatMap((fact) => (fact.kind === 'ofac' && fact.entry ? [fact.entry] : []));
  const groups = [
    statements.length ? `the PSC ${plural(statements.length, 'statement', 'statements')} on ${joinAll(statements)}` : '',
    entries.length ? `OFAC SDN ${plural(entries.length, 'entry', 'entries')} ${joinAll(entries)}` : '',
  ].filter(Boolean);
  return groups.join(statements.length > 1 ? ', and ' : ' and ');
};

const supportLine = ({ records, deciding }: Proof): string => {
  const count = deciding.length;
  if (!count) return 'removing any single one leaves it blocked.';
  const lead = count === records
    ? plural(count, 'removing it unblocks it', 'removing any one unblocks it')
    : count === 1 ? 'only one, if removed, unblocks it' : `any one of these ${count}, if removed, unblocks it`;
  return `${lead}: ${decidingList(deciding)}.`;
};

const liveLine = ({ live }: Proof): string => {
  const hops = live.matching === live.hops
    ? live.hops === 1 ? 'The ownership hop matches' : live.hops === 2 ? 'Both ownership hops match' : `All ${live.hops} ownership hops match`
    : `Only ${live.matching} of ${live.hops} ownership hops match`;
  const names = (still: boolean) => live.listed.filter((party) => party.still === still).map((party) => formatCompanyName(party.party));
  const kept = names(true);
  const gone = names(false);
  const listed = [
    kept.length ? `${joinAll(kept)} ${plural(kept.length, 'is', 'are')} still on the OFAC SDN list of ${shortDate(proof.ofacModified)}` : '',
    gone.length ? `${joinAll(gone)} ${plural(gone.length, 'is', 'are')} no longer on it` : '',
  ].filter(Boolean).join(' and ');
  return `${hops} the Companies House register and ${listed}, so the chain is ${live.intact ? 'intact' : 'not intact today'}.`;
};

export function ProofLines({ number }: { number: string }) {
  const entry = companies[number];
  if (!entry) return null;
  return (
    <div className="mt-4 max-w-[64ch] space-y-1 text-sm leading-relaxed text-muted-foreground">
      <p data-testid="proof-support">
        <span className="font-medium text-foreground">Rests on {entry.records} {plural(entry.records, 'record', 'records')}</span>; {supportLine(entry)}
      </p>
      <p data-testid="proof-live">
        <span className="font-medium text-foreground">Checked live on {shortDate(proof.checked)}.</span> {liveLine(entry)}
      </p>
    </div>
  );
}
