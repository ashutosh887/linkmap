import { Link } from 'react-router-dom';
import { formatInteger, globalStore, latvia, schemaCountsMeasured } from '@/content/measured';
import { cn } from '@/lib/utils';

interface CoverageRow {
  id: string;
  name: string;
  scope: string;
  numbers: string;
  action?: { label: string; to: string };
}

const nodes = schemaCountsMeasured.nodes;
const edges = schemaCountsMeasured.relationships;

const ROWS: CoverageRow[] = [
  {
    id: 'uk',
    name: 'United Kingdom',
    scope: 'Companies House and the People with Significant Control register, 1 Dec 2026',
    numbers: `${formatInteger(nodes.Company ?? 0)} companies, ${formatInteger((edges.OWNS ?? 0) + (edges.CONTROLS ?? 0))} ownership and control edges`,
    action: { label: 'Screen a UK company', to: '/screen' },
  },
  {
    id: 'lv',
    name: 'Latvia',
    scope: 'Register of Enterprises shareholders and beneficial owners, data.gov.lv, CC0',
    numbers: `${formatInteger(latvia.companies)} companies, ${formatInteger(latvia.owns)} shareholding edges, ${latvia.verdicts} with a verdict under some regime`,
    action: { label: 'Screen a Latvian company', to: '/lv' },
  },
  {
    id: 'global',
    name: 'Worldwide, by LEI',
    scope: 'GLEIF Golden Copy, 2 Dec 2026, CC0. Accounting-consolidation parents, not percentages',
    numbers: `${formatInteger(globalStore.leis)} LEIs read, ${formatInteger(globalStore.entities)} in the screening graph, ${formatInteger(globalStore.listedParents)} with a listed parent`,
    action: { label: 'Look up an LEI', to: '/entity' },
  },
  {
    id: 'regimes',
    name: 'Sanctions regimes',
    scope: 'OFAC SDN (US), UK Sanctions List, EU financial sanctions file; each applied by its own test',
    numbers: `${formatInteger(nodes.Sanctioned ?? 0)} OFAC, ${formatInteger(nodes.UKDesignated ?? 0)} UK and ${formatInteger(nodes.EUDesignated ?? 0)} EU list entries`,
  },
];

export function Coverage({ className }: { className?: string }) {
  return (
    <section aria-labelledby="coverage-title" data-testid="coverage" className={cn('rounded-lg border border-border', className)}>
      <h2 id="coverage-title" className="border-b border-border px-4 py-3 text-lg font-semibold">What LinkMap covers</h2>
      <ul className="divide-y divide-border">
        {ROWS.map((row) => (
          <li key={row.id} data-testid={`coverage-${row.id}`} className="grid gap-x-6 gap-y-1 px-4 py-3 text-sm sm:grid-cols-[10rem_1fr_auto]">
            <p className="font-medium">{row.name}</p>
            <div>
              <p className="num">{row.numbers}</p>
              <p className="text-muted-foreground">{row.scope}</p>
            </div>
            {row.action ? <Link to={row.action.to} className="link inline-flex min-h-11 items-center whitespace-nowrap sm:justify-end">{row.action.label}</Link> : <span />}
          </li>
        ))}
      </ul>
    </section>
  );
}
