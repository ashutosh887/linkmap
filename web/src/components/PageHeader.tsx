import type { ReactNode } from 'react';

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="border-b border-rule bg-muted/50">
      <div className="survey-grid">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
          <h1 className="max-w-3xl font-heading text-4xl leading-[1.08] font-semibold sm:text-5xl">{title}</h1>
          {children ? <div className="mt-4 max-w-2xl text-lg leading-relaxed text-ink-soft">{children}</div> : null}
        </div>
      </div>
    </header>
  );
}
