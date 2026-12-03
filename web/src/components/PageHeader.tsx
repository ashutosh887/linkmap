import type { ReactNode } from 'react';

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="border-b border-border bg-card">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <h1 className="display max-w-3xl text-4xl sm:text-6xl">{title}</h1>
        {children ? <div className="mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">{children}</div> : null}
      </div>
    </header>
  );
}
