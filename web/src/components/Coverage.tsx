import { Link } from 'react-router-dom';
import { crossborder, estonia, formatInteger, globalStore, latvia, schemaCountsMeasured, slovakia, store } from '@/content/measured';
import { Cite } from '@/components/SourceLine';
import { cn } from '@/lib/utils';
import { ArrowRightIcon } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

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
    scope: `Companies House PSC register, snapshot ${store.snapshot}`,
    entities: `${formatInteger(nodes.Company ?? 0)} companies`,
    links: `${formatInteger((edges.OWNS ?? 0) + (edges.CONTROLS ?? 0))} ownership and control links`,
    verdicts: 'OFAC, UK and EU rules run',
    file: 'results/schema_counts.json',
    action: { label: 'Screen a UK company', to: '/screen' },
  },
  {
    id: 'lv',
    name: 'Latvia',
    scope: 'Register of Enterprises, data.gov.lv, CC0',
    entities: `${formatInteger(latvia.companies)} companies`,
    links: `${formatInteger(latvia.owns)} shareholdings`,
    verdicts: `${formatInteger(latvia.verdicts)} companies`,
    file: 'results/lv_counts.txt',
    action: { label: 'Screen a Latvian company', to: '/lv' },
  },
  {
    id: 'ee',
    name: 'Estonia',
    scope: 'e-Business Register shareholders and beneficial owners, CC BY 4.0, 3 Dec 2026',
    entities: `${formatInteger(estonia.companies)} companies`,
    links: `${formatInteger(estonia.owns)} shareholdings`,
    verdicts: `${formatInteger(estonia.verdicts)} companies`,
    file: 'results/ee_counts.txt',
    action: { label: 'Screen an Estonian company', to: '/ee' },
  },
  {
    id: 'sk',
    name: 'Slovakia',
    scope: 'Register of Legal Entities (RPO), CC BY 4.0, 3 Dec 2026. Percentages are deposit shares',
    entities: `${formatInteger(slovakia.companies)} companies`,
    links: `${formatInteger(slovakia.owns)} shareholdings`,
    verdicts: `${formatInteger(slovakia.verdicts)} companies`,
    file: 'results/sk_counts.txt',
    action: { label: 'Screen a Slovak company', to: '/sk' },
  },
  {
    id: 'global',
    name: 'Other countries, by LEI',
    scope: 'GLEIF Golden Copy, 2 Dec 2026, CC0. Consolidation parents, no percentages',
    entities: `${formatInteger(globalStore.entities)} entities`,
    links: `${formatInteger(globalStore.parents)} declared parents`,
    verdicts: `${formatInteger(globalStore.listedParents)} with a listed parent`,
    file: 'results/global_build.txt',
    action: { label: 'Look up an LEI', to: '/entity' },
  },
];

export function Coverage({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <div data-testid="coverage" className={cn('min-w-0', className)}>
      <div className="overflow-hidden rounded-xl border">
        <Table>
          <caption className="sr-only">Registers LinkMap screens, with counts from the results files</caption>
          <TableHeader className="bg-muted/50">
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-4">Register</TableHead>
              <TableHead className="text-right">Entities</TableHead>
              <TableHead className="hidden text-right sm:table-cell">Links</TableHead>
              <TableHead className="hidden text-right md:table-cell">Flagged by a sanctions rule</TableHead>
              <TableHead className="pr-4 text-right"><span className="sr-only">Open</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {COVERAGE_ROWS.map((row) => (
              <TableRow key={row.id} data-testid={`coverage-${row.id}`}>
                <TableHead scope="row" className="h-auto py-3 pl-4 font-normal whitespace-normal">
                  <span className="block font-medium">{row.name}</span>
                  {compact ? null : <span className="mt-0.5 block max-w-[48ch] text-muted-foreground">{row.scope}. <Cite file={row.file} className="text-xs" /></span>}
                </TableHead>
                <TableCell className="num text-right">{row.entities}</TableCell>
                <TableCell className="num hidden text-right text-muted-foreground sm:table-cell">{row.links}</TableCell>
                <TableCell className="num hidden text-right text-muted-foreground md:table-cell">{row.verdicts}</TableCell>
                <TableCell className="pr-2 text-right">
                  <Link to={row.action.to} aria-label={row.action.label} className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'min-h-11 min-w-11 gap-1 text-sm')}>
                    <span className="max-sm:sr-only">Open</span>
                    <ArrowRightIcon aria-hidden="true" />
                  </Link>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {compact ? null : (
        <p className="mt-4 max-w-[68ch] text-sm text-muted-foreground">
          Between the UK, Latvia, Estonia and Slovakia, <span className="num">{formatInteger(crossborder.links)}</span> ownership links cross a border. Owners reach <span className="num">{formatInteger(crossborder.companies)}</span> companies through one of them, and <span className="num">{formatInteger(crossborder.twoBorders)}</span> chains cross two borders. <Cite file="results/crossborder_chains.txt" />
        </p>
      )}
    </div>
  );
}
