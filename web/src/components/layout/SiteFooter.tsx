import { Link } from 'react-router-dom';
import { Wordmark } from '@/components/Wordmark';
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
    <footer className="mt-12 border-t border-rule bg-paper">
      <div className="mx-auto grid max-w-6xl gap-12 px-4 py-12 sm:px-6 md:grid-cols-[1fr_1.4fr_1fr]">
        <div className="space-y-4">
          <Link to="/" aria-label="LinkMap, back to the start page" className="inline-flex min-h-11 items-center text-teal-deep">
            <Wordmark />
          </Link>
          <p className="prose-measure text-sm text-ink-soft">{site.tagline}</p>
          <p className="text-sm font-medium">{site.disclaimer}</p>
        </div>
        <div>
          <h2 className="eyebrow">Data sources and licences</h2>
          <ul className="mt-4 divide-y divide-rule border-y border-rule text-sm">
            {dataSources.map((source) => (
              <li key={source.id} className="flex flex-wrap items-center justify-between gap-x-4">
                <a href={source.url} className={linkClass}>{source.name}</a>
                <a href={source.licenceUrl} className="link inline-flex min-h-11 items-center text-sm text-ink-soft">{source.licence}</a>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="eyebrow">Explore</h2>
          <ul className="mt-4 border-t border-rule">
            {explore.map((item) => (
              <li key={item.to} className="border-b border-rule"><Link to={item.to} className={linkClass}>{item.label}</Link></li>
            ))}
            <li className="border-b border-rule"><a href={site.repoUrl} className={linkClass}>Source on GitHub</a></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-rule">
        <div className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-4 text-sm text-ink-soft sm:flex-row sm:justify-between sm:px-6">
          <p className="flex flex-wrap items-center gap-x-2">
            {site.relateNote}
            <a href="https://relatedb.ai" className={linkClass}>relatedb.ai</a>
          </p>
          <p className="flex items-center">{site.hackathon}. {site.licence} licence.</p>
        </div>
      </div>
    </footer>
  );
}
