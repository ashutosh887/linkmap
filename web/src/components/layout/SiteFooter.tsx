import { Link } from 'react-router-dom';
import { Wordmark } from '@/components/Wordmark';
import { CONTAINER } from '@/components/Section';
import { Separator } from '@/components/ui/separator';
import { site } from '@/content';
import { store } from '@/content/measured';
import { cn } from '@/lib/utils';

const linkClass = 'inline-flex min-h-11 items-center text-sm text-muted-foreground hover:text-foreground';

const LINKS = [
  { label: 'How it works', to: '/how-it-works' },
  { label: 'Cases', to: '/cases' },
  { label: 'Results', to: '/results' },
  { label: 'Open in Neo4j', to: '/how-it-works#open-in' },
  { label: 'Data and licences', to: '/how-it-works#sources' },
  { label: 'GitHub', href: site.repoUrl },
  { label: 'Relate', href: 'https://relatedb.ai' },
  { label: `${site.licence} licence`, href: `${site.repoUrl}/blob/main/LICENSE` },
  { label: 'llms.txt', href: '/llms.txt' },
] as const;

export function SiteFooter() {
  return (
    <footer className={cn(CONTAINER, 'mt-auto')}>
      <Separator className="bg-foreground" />
      <div className="flex flex-col gap-4 py-8 lg:flex-row lg:items-start lg:justify-between lg:gap-8">
        <div className="max-w-sm">
          <Link to="/" aria-label="LinkMap, back to the start page" className="inline-flex min-h-11 items-center text-foreground">
            <Wordmark />
          </Link>
          <p className="mt-2 text-sm text-muted-foreground">{site.disclaimer}</p>
          <p className="num mt-2 text-sm text-muted-foreground">Register snapshot of {store.snapshot}. {site.hackathon} entry.</p>
        </div>
        <nav aria-label="Footer">
          <ul className="flex flex-wrap gap-x-4 lg:justify-end">
            {LINKS.map((link) => (
              <li key={link.label}>
                {'to' in link ? <Link to={link.to} className={linkClass}>{link.label}</Link> : <a href={link.href} className={linkClass}>{link.label}</a>}
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  );
}
