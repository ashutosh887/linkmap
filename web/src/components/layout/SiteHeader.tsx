import { lazy, Suspense, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { MenuIcon } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { Wordmark } from '@/components/Wordmark';
import { GithubMark } from '@/components/GithubMark';
import { site } from '@/content';
import { NAV } from './nav';
import { cn } from '@/lib/utils';

const MobileMenu = lazy(() => import('./MobileMenu'));

const linkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'relative inline-flex min-h-11 min-w-11 items-center justify-center px-3 text-sm transition-colors duration-150',
    isActive ? 'text-foreground after:absolute after:inset-x-3 after:bottom-0 after:h-px after:bg-foreground' : 'text-muted-foreground hover:text-foreground',
  );

function MenuButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="Open menu" aria-expanded={false} className={cn(buttonVariants({ variant: 'outline', size: 'icon' }), 'size-11 md:hidden')}>
      <MenuIcon />
    </button>
  );
}

export function SiteHeader() {
  const [requested, setRequested] = useState(false);
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur-md supports-[backdrop-filter]:bg-background/75">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-4 sm:px-6">
        <Link to="/" className="-mx-1 inline-flex min-h-11 min-w-11 items-center rounded-md px-1 text-foreground" aria-label="LinkMap home">
          <Wordmark />
        </Link>
        <nav aria-label="Main" className="hidden h-16 flex-1 items-stretch md:flex">
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} className={linkClass}>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="hidden items-center gap-2 md:flex">
          <a href={site.repoUrl} className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'min-h-11 gap-2 px-3 text-muted-foreground hover:text-foreground')}>
              <GithubMark className="size-4" />
              GitHub
            </a>
            <Link to="/screen" className={cn(buttonVariants({ size: 'sm' }), 'min-h-11 px-4')}>
              Screen a company
            </Link>
        </div>
        {requested ? (
          <Suspense fallback={<MenuButton onClick={() => undefined} />}>
            <MobileMenu />
          </Suspense>
        ) : (
          <MenuButton onClick={() => setRequested(true)} />
        )}
      </div>
    </header>
  );
}
