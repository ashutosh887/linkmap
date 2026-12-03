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
    buttonVariants({ variant: 'ghost' }),
    'min-w-11 px-3.5 text-muted-foreground',
    isActive && 'bg-accent font-semibold text-accent-foreground hover:bg-accent',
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
    <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur-md supports-[backdrop-filter]:bg-background/70">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link to="/" className="-mx-1 inline-flex min-h-11 min-w-11 items-center rounded-md px-1 text-foreground" aria-label="LinkMap home">
          <Wordmark />
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} className={linkClass}>
              {item.label}
            </NavLink>
          ))}
          <a href={site.repoUrl} className={cn(buttonVariants({ variant: 'outline' }), 'ml-3 min-w-11 gap-2 px-4')}>
            <GithubMark className="size-4" />
            GitHub
          </a>
        </nav>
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
