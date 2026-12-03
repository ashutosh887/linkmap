import { Link } from 'react-router-dom';
import { Wordmark } from '@/components/Wordmark';
import { site } from '@/content';

const linkClass = 'link inline-flex min-h-11 items-center text-sm';

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-border">
      <div className="mx-auto flex max-w-6xl flex-col gap-x-8 gap-y-2 px-4 py-6 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <Link to="/" aria-label="LinkMap, back to the start page" className="inline-flex min-h-11 items-center text-foreground">
          <Wordmark />
        </Link>
        <p className="max-w-xl text-sm text-muted-foreground">{site.disclaimer}</p>
        <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-5">
          <Link to="/how-it-works#sources" className={linkClass}>Data and licences</Link>
          <a href={site.repoUrl} className={linkClass}>Source on GitHub</a>
          <a href="https://relatedb.ai" className={linkClass}>Built on Relate</a>
          <span className="text-sm text-muted-foreground">{site.licence} licence</span>
        </nav>
      </div>
    </footer>
  );
}
