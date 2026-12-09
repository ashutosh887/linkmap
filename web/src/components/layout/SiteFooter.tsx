import { Link } from 'react-router-dom';
import { Wordmark } from '@/components/Wordmark';
import { CONTAINER } from '@/components/Section';
import { site } from '@/content';
import { store } from '@/content/measured';
import { cn } from '@/lib/utils';

const linkClass = 'inline-flex min-h-11 min-w-11 items-center text-sm text-muted-foreground transition-colors hover:text-foreground';

const GROUPS = [
  {
    title: 'Product',
    links: [
      { label: 'Screen a company', to: '/screen' },
      { label: 'Portfolio', to: '/portfolio' },
      { label: 'What if', to: '/what-if' },
      { label: 'Cases', to: '/cases' },
    ],
  },
  {
    title: 'Method',
    links: [
      { label: 'How it works', to: '/how-it-works' },
      { label: 'Results', to: '/results' },
      { label: 'For judges', to: '/judges' },
      { label: 'Open in Neo4j', to: '/how-it-works#open-in' },
      { label: 'Data and licences', to: '/how-it-works#sources' },
    ],
  },
  {
    title: 'Project',
    links: [
      { label: 'GitHub', href: site.repoUrl },
      { label: 'Relate', href: 'https://relatedb.ai' },
      { label: `${site.licence} licence`, href: `${site.repoUrl}/blob/main/LICENSE` },
      { label: 'llms.txt', href: '/llms.txt' },
    ],
  },
] as const;

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-border bg-muted/30">
      <div className={cn(CONTAINER, 'grid gap-10 py-12 sm:py-16 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-16')}>
        <div className="max-w-sm">
          <Link to="/" aria-label="LinkMap, back to the start page" className="inline-flex min-h-11 items-center text-foreground">
            <Wordmark />
          </Link>
          <p className="mt-3 text-sm text-muted-foreground">{site.disclaimer}</p>
          <p className="num mt-3 text-sm text-muted-foreground">Register snapshot taken {store.snapshot}. Every blocked chain rechecked against the live register on {store.liveChecked} and the OFAC and UK lists fetched {store.listsFetched}. An entry to the {site.hackathon}.</p>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 gap-x-10 gap-y-8 sm:grid-cols-3 sm:gap-x-16">
          {GROUPS.map((group) => (
            <div key={group.title}>
              <p className="text-sm font-medium text-foreground">{group.title}</p>
              <ul className="mt-2">
                {group.links.map((link) => (
                  <li key={link.label}>
                    {'to' in link ? <Link to={link.to} className={linkClass}>{link.label}</Link> : <a href={link.href} className={linkClass}>{link.label}</a>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
    </footer>
  );
}
