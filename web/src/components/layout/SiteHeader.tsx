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
    'relative px-3 py-2 text-[0.95rem] font-medium text-ink-soft transition-colors hover:text-ink',
    isActive && 'text-ink after:absolute after:inset-x-3 after:-bottom-[13px] after:h-0.5 after:bg-teal-mid',
  );

function MenuButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="Open menu" className={cn(buttonVariants({ variant: 'outline', size: 'icon' }), 'size-10 md:hidden')}>
      <MenuIcon />
    </button>
  );
}

export function SiteHeader() {
  const [requested, setRequested] = useState(false);
  return (
    <header className="sticky top-0 z-40 border-b border-rule bg-paper/95 backdrop-blur supports-[backdrop-filter]:bg-paper/85">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link to="/" className="text-teal-deep" aria-label="LinkMap home">
          <Wordmark />
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} className={linkClass}>
              {item.label}
            </NavLink>
          ))}
          <a
            href={site.repoUrl}
            className={cn(buttonVariants({ variant: 'outline', size: 'default' }), 'ml-3 h-9 gap-2 px-3')}
          >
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
