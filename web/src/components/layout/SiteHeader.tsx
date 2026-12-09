import { lazy, Suspense, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { MenuIcon } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { Wordmark } from '@/components/Wordmark';
import { GithubMark } from '@/components/GithubMark';
import { site } from '@/content';
import { NAV } from './nav';
import { CONTAINER } from '@/components/Section';
import { cn } from '@/lib/utils';

const MobileMenu = lazy(() => import('./MobileMenu'));

const linkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'inline-flex min-h-11 items-center rounded-md px-2 text-sm font-medium whitespace-nowrap transition-colors duration-150 lg:px-3',
    isActive ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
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
    <header className="sticky top-0 z-40 border-b border-border/70 bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      <div className={cn(CONTAINER, 'flex h-16 items-center justify-between gap-4 lg:gap-6')}>
        <Link to="/" className="-mx-1 inline-flex min-h-11 min-w-11 items-center rounded-md px-1 text-foreground" aria-label="LinkMap home">
          <Wordmark />
        </Link>
        <nav aria-label="Main" className="hidden flex-1 items-center gap-1 md:flex">
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} className={(state) => cn(linkClass(state), 'wide' in item && 'max-lg:hidden')}>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="hidden items-center gap-2 md:flex">
          <a href={site.repoUrl} aria-label="LinkMap on GitHub" className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'text-muted-foreground hover:text-foreground')}>
            <GithubMark className="size-5" />
          </a>
          <Link to="/screen" className={cn(buttonVariants({ size: 'sm' }), 'min-h-11 px-4 max-lg:hidden')}>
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
