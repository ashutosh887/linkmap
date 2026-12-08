import { useEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { SiteFooter } from './SiteFooter';
import { SiteHeader } from './SiteHeader';

export function Layout() {
  const { pathname, hash } = useLocation();
  const previousPath = useRef<string | null>(null);
  useEffect(() => {
    const cameFrom = previousPath.current;
    previousPath.current = pathname;
    if (!hash) {
      const withinScreen = pathname.startsWith('/screen') && cameFrom?.startsWith('/screen');
      if (!withinScreen) window.scrollTo(0, 0);
      return;
    }
    const id = decodeURIComponent(hash.slice(1));
    const deadline = Date.now() + 8000;
    let frame = 0;
    let settleUntil = 0;
    const seek = () => {
      const target = document.getElementById(id);
      if (target) {
        if (!settleUntil) settleUntil = Date.now() + 800;
        target.scrollIntoView();
        if (Date.now() < settleUntil) frame = requestAnimationFrame(seek);
      } else if (Date.now() < deadline) frame = requestAnimationFrame(seek);
    };
    seek();
    return () => cancelAnimationFrame(frame);
  }, [pathname, hash]);
  return (
    <>
      <a href="#main" className="fixed top-2 left-2 z-50 inline-flex min-h-11 -translate-y-20 items-center rounded-md bg-primary px-4 text-primary-foreground transition-none focus:translate-y-0">
        Skip to the content
      </a>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="outline-none">
        <Outlet />
      </main>
      <SiteFooter />
    </>
  );
}
