import { useRouteError } from 'react-router-dom';
import { Button, buttonVariants } from '@/components/ui/button';

export function RouteError() {
  const error = useRouteError();
  const detail = error instanceof Error ? error.message : 'Unknown error';
  return (
    <main id="main" className="mx-auto max-w-2xl px-4 py-24 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">This page did not load</h1>
      <p className="mt-4 text-muted-foreground">
        The site was updated while this tab was open, or the connection dropped. Reload to get the current version.
      </p>
      <div className="mt-6 flex gap-3">
        <Button type="button" size="lg" onClick={() => location.reload()}>Reload</Button>
        <a href="/" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
          Home
        </a>
      </div>
      <p className="mt-6 text-sm text-muted-foreground">{detail}</p>
    </main>
  );
}
