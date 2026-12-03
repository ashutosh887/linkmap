import type { ReactNode } from 'react';

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="border-b border-border">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <h1 className="font-heading text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
        {children ? <div className="mt-3 max-w-prose text-base leading-relaxed text-muted-foreground">{children}</div> : null}
      </div>
    </header>
  );
}
