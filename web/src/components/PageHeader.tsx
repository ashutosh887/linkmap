import type { ReactNode } from 'react';

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="relative isolate overflow-hidden border-b border-border">
      <div aria-hidden="true" className="bg-grid mask-fade-b absolute inset-0 -z-10" />
      <div className="mx-auto max-w-6xl px-4 pt-12 pb-10 sm:px-6 sm:pt-16">
        <h1 className="enter font-heading text-4xl font-semibold tracking-[-0.03em] sm:text-5xl">{title}</h1>
        {children ? <div className="enter mt-4 max-w-prose text-lg leading-relaxed text-muted-foreground" style={{ animationDelay: '80ms' }}>{children}</div> : null}
      </div>
    </header>
  );
}
