import { Link } from 'react-router-dom';
import { Wordmark } from '@/components/Wordmark';
import { Separator } from '@/components/ui/separator';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { dataSources, site } from '@/content';

const linkClass = 'link inline-flex min-h-11 items-center text-sm';

const explore = [
  { to: '/screen', label: 'Screen a company' },
  { to: '/portfolio', label: 'Screen a portfolio' },
  { to: '/what-if', label: 'What if one party were designated' },
  { to: '/screen/01544410#run-cypher', label: 'Run the Cypher console' },
  { to: '/how-it-works', label: 'How it works' },
  { to: '/how-it-works#open-in', label: 'Open in Neo4j or your agent' },
  { to: '/results', label: 'Results' },
];

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-border bg-card">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        <div className="space-y-4">
          <Link to="/" aria-label="LinkMap, back to the start page" className="inline-flex min-h-11 items-center text-foreground">
            <Wordmark />
          </Link>
          <p className="prose-measure text-sm text-muted-foreground">{site.tagline}</p>
          <p className="prose-measure text-sm font-medium">{site.disclaimer}</p>
          <h2 className="pt-2 text-sm font-semibold">Explore</h2>
          <ul className="-mt-2 grid gap-x-6 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            {explore.map((item) => (
              <li key={item.to}><Link to={item.to} className={linkClass}>{item.label}</Link></li>
            ))}
            <li><a href={site.repoUrl} className={linkClass}>Source on GitHub</a></li>
          </ul>
        </div>
        <div>
          <h2 className="text-sm font-semibold">Data sources and licences</h2>
          <div className="mt-3 overflow-hidden rounded-lg border border-border bg-background">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead scope="col" className="px-3 text-muted-foreground">Source</TableHead>
                  <TableHead scope="col" className="px-3 text-muted-foreground">Licence</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {dataSources.map((source) => (
                  <TableRow key={source.id}>
                    <TableCell className="px-3 py-0 whitespace-normal"><a href={source.url} className={linkClass}>{source.name}</a></TableCell>
                    <TableCell className="px-3 py-0 whitespace-normal"><a href={source.licenceUrl} className="link inline-flex min-h-11 items-center text-sm">{source.licence}</a></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      </div>
      <Separator />
      <div className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-4 text-sm text-muted-foreground sm:flex-row sm:justify-between sm:px-6">
        <p className="flex flex-wrap items-center gap-x-2">
          {site.relateNote}
          <a href="https://relatedb.ai" className={linkClass}>relatedb.ai</a>
        </p>
        <p className="flex items-center">{site.hackathon}. {site.licence} licence.</p>
      </div>
    </footer>
  );
}
