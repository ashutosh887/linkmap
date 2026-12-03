import { useRouteError } from 'react-router-dom';
import { Button } from '@/components/ui/button';

export function RouteError() {
  const error = useRouteError();
  const detail = error instanceof Error ? error.message : 'Unknown error';
  return (
    <main id="main" className="mx-auto max-w-2xl px-4 py-24 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-[-0.02em]">This page did not load</h1>
      <p className="mt-4 text-muted-foreground">
        The site was updated while this tab was open, or the connection dropped. Reload to get the current version.
      </p>
      <div className="mt-6 flex gap-3">
        <Button type="button" size="lg" className="h-11 px-5" onClick={() => location.reload()}>Reload</Button>
        <a href="/" className="inline-flex h-11 items-center rounded-md border border-border bg-card px-5 text-sm font-medium transition-colors duration-150 hover:border-border-strong hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Home
        </a>
      </div>
      <p className="mt-6 font-mono text-xs text-muted-foreground">{detail}</p>
    </main>
  );
}
