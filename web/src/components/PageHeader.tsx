import type { ReactNode } from 'react';

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="border-b border-rule">
      <div className="survey-grid">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
          <h1 className="max-w-3xl font-heading text-3xl leading-[1.1] font-semibold sm:text-4xl">{title}</h1>
          {children ? <div className="mt-3 max-w-2xl text-base leading-relaxed text-ink-soft sm:text-lg">{children}</div> : null}
        </div>
      </div>
    </header>
  );
}
