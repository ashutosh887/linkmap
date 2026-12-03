import { Link } from 'react-router-dom';
import { Wordmark } from '@/components/Wordmark';
import { site } from '@/content';
import { store } from '@/content/measured';

const linkClass = 'inline-flex min-h-11 min-w-11 items-center text-sm text-muted-foreground transition-colors duration-150 hover:text-foreground lg:min-h-8';

const COLUMNS = [
  {
    title: 'Screen',
    links: [
      { label: 'A company', to: '/screen' },
      { label: 'A portfolio', to: '/portfolio' },
      { label: 'A Latvian company', to: '/lv' },
      { label: 'An Estonian company', to: '/ee' },
      { label: 'A Slovak company', to: '/sk' },
      { label: 'Any LEI', to: '/entity' },
      { label: 'What if', to: '/what-if' },
    ],
  },
  {
    title: 'Method',
    links: [
      { label: 'How it works', to: '/how-it-works' },
      { label: 'Cases', to: '/cases' },
      { label: 'Results', to: '/results' },
      { label: 'Open in Neo4j', to: '/how-it-works#open-in' },
      { label: 'Data and licences', to: '/how-it-works#sources' },
    ],
  },
  {
    title: 'For machines',
    links: [
      { label: 'llms.txt', href: '/llms.txt' },
      { label: 'llms-full.txt', href: '/llms-full.txt' },
      { label: 'Sitemap', href: '/sitemap.xml' },
      { label: 'Store info', href: '/store-info.json' },
    ],
  },
  {
    title: 'Source',
    links: [
      { label: 'GitHub', href: site.repoUrl },
      { label: 'Relate', href: 'https://relatedb.ai' },
      { label: `${site.licence} licence`, href: `${site.repoUrl}/blob/main/LICENSE` },
    ],
  },
] as const;

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-foreground">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 pt-12 pb-8 sm:px-6 lg:grid-cols-[1fr_2fr]">
        <div>
          <Link to="/" aria-label="LinkMap, back to the start page" className="inline-flex min-h-11 items-center text-foreground">
            <Wordmark />
          </Link>
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-muted-foreground">{site.disclaimer}</p>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 gap-8 sm:grid-cols-4">
          {COLUMNS.map((column) => (
            <div key={column.title}>
              <h2 className="text-sm font-bold text-foreground">{column.title}</h2>
              <ul className="mt-3">
                {column.links.map((link) => (
                  <li key={link.label}>
                    {'to' in link ? <Link to={link.to} className={linkClass}>{link.label}</Link> : <a href={link.href} className={linkClass}>{link.label}</a>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
      <div className="border-t border-border">
        <p className="num mx-auto max-w-6xl px-4 py-5 text-sm text-muted-foreground sm:px-6">
          Register snapshot of {store.snapshot}. {site.hackathon} entry.
        </p>
      </div>
    </footer>
  );
}
