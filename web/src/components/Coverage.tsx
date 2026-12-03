import { Link } from 'react-router-dom';
import { crossborder, estonia, formatInteger, globalStore, latvia, schemaCountsMeasured, slovakia } from '@/content/measured';
import { Cite } from '@/components/SourceLine';
import { cn } from '@/lib/utils';

interface CoverageRow {
  id: string;
  name: string;
  scope: string;
  entities: string;
  links: string;
  verdicts: string;
  file: string;
  action: { label: string; to: string };
}

const nodes = schemaCountsMeasured.nodes;
const edges = schemaCountsMeasured.relationships;

export const COVERAGE_ROWS: CoverageRow[] = [
  {
    id: 'uk',
    name: 'United Kingdom',
    scope: 'Companies House PSC register, 1 Dec 2026',
    entities: `${formatInteger(nodes.Company ?? 0)} companies`,
    links: `${formatInteger((edges.OWNS ?? 0) + (edges.CONTROLS ?? 0))} ownership and control links`,
    verdicts: 'OFAC, UK, EU, UN',
    file: 'results/schema_counts.json',
    action: { label: 'Screen a UK company', to: '/screen' },
  },
  {
    id: 'lv',
    name: 'Latvia',
    scope: 'Register of Enterprises, data.gov.lv, CC0',
    entities: `${formatInteger(latvia.companies)} companies`,
    links: `${formatInteger(latvia.owns)} shareholdings`,
    verdicts: `${formatInteger(latvia.verdicts)} with a verdict`,
    file: 'results/lv_counts.txt',
    action: { label: 'Screen a Latvian company', to: '/lv' },
  },
  {
    id: 'ee',
    name: 'Estonia',
    scope: 'e-Business Register shareholders and beneficial owners, CC BY 4.0, 3 Dec 2026',
    entities: `${formatInteger(estonia.companies)} companies`,
    links: `${formatInteger(estonia.owns)} shareholdings`,
    verdicts: `${formatInteger(estonia.verdicts)} with a verdict`,
    file: 'results/ee_counts.txt',
    action: { label: 'Screen an Estonian company', to: '/ee' },
  },
  {
    id: 'sk',
    name: 'Slovakia',
    scope: 'Register of Legal Entities (RPO), CC BY 4.0, 3 Dec 2026. Percentages are deposit shares',
    entities: `${formatInteger(slovakia.companies)} companies`,
    links: `${formatInteger(slovakia.owns)} shareholdings`,
    verdicts: `${formatInteger(slovakia.verdicts)} with a verdict`,
    file: 'results/sk_counts.txt',
    action: { label: 'Screen a Slovak company', to: '/sk' },
  },
  {
    id: 'global',
    name: 'Worldwide, by LEI',
    scope: 'GLEIF Golden Copy, 2 Dec 2026, CC0. Consolidation parents, no percentages',
    entities: `${formatInteger(globalStore.entities)} entities`,
    links: `${formatInteger(globalStore.parents)} declared parents`,
    verdicts: `${formatInteger(globalStore.listedParents)} with a listed parent`,
    file: 'results/global_build.txt',
    action: { label: 'Look up an LEI', to: '/entity' },
  },
];

export function Coverage({ className }: { className?: string }) {
  return (
    <div data-testid="coverage" className={cn('min-w-0', className)}>
      <table className="w-full border-collapse text-left text-sm max-md:border-t max-md:border-foreground">
        <caption className="sr-only">Registers LinkMap screens, with counts from the results files</caption>
        <thead className="max-md:sr-only">
          <tr className="border-b border-foreground">
            <th scope="col" className="py-2 pr-4 font-semibold">Register</th>
            <th scope="col" className="py-2 pr-4 text-right font-semibold">Entities</th>
            <th scope="col" className="py-2 pr-4 text-right font-semibold">Links</th>
            <th scope="col" className="py-2 pr-4 text-right font-semibold">Verdicts</th>
            <th scope="col" className="py-2 font-semibold"><span className="sr-only">Open</span></th>
          </tr>
        </thead>
        <tbody>
          {COVERAGE_ROWS.map((row) => (
            <tr key={row.id} data-testid={`coverage-${row.id}`} className="grid grid-cols-2 gap-x-4 border-b border-border py-3 md:table-row md:py-0">
              <th scope="row" className="col-span-2 py-0 pr-4 align-top font-normal md:py-3">
                <span className="block font-semibold">{row.name}</span>
                <span className="block text-muted-foreground">{row.scope}. <Cite file={row.file} className="text-xs" /></span>
              </th>
              <td className="num pr-4 align-top md:py-3 md:text-right md:whitespace-nowrap">{row.entities}</td>
              <td className="num pr-4 align-top md:py-3 md:text-right md:whitespace-nowrap">{row.links}</td>
              <td className="num pr-4 align-top md:py-3 md:text-right">{row.verdicts}</td>
              <td className="align-top md:py-2 md:text-right">
                <Link to={row.action.to} className="link inline-flex min-h-11 items-center whitespace-nowrap">{row.action.label}</Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-4 max-w-[68ch] text-sm text-muted-foreground">
        <span className="num">{formatInteger(crossborder.links)}</span> ownership links cross a border between the UK, Latvia, Estonia and Slovakia; <span className="num">{formatInteger(crossborder.companies)}</span> companies are held through one, and <span className="num">{formatInteger(crossborder.twoBorders)}</span> chains cross two borders. <Cite file="results/crossborder_chains.txt" />
      </p>
    </div>
  );
}
