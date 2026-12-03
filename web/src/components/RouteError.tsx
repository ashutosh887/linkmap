import { useRouteError } from 'react-router-dom';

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
        <button
          type="button"
          onClick={() => location.reload()}
          className="inline-flex h-11 items-center rounded-xl bg-primary px-5 text-sm font-medium text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Reload
        </button>
        <a href="/" className="inline-flex h-11 items-center rounded-xl border px-5 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Home
        </a>
      </div>
      <p className="mt-6 font-mono text-xs text-muted-foreground">{detail}</p>
    </main>
  );
}
