import type { ReactNode } from 'react';

interface Props {
  id: string;
  title: string;
  lede?: ReactNode;
  testId?: string;
  children: ReactNode;
}

export function MemoSection({ id, title, lede, testId, children }: Props) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} data-testid={testId} className="scroll-mt-36 border-t border-ink pt-5 lg:scroll-mt-24">
      <h3 id={`${id}-title`} className="font-heading text-2xl font-medium">{title}</h3>
      {lede ? <p className="mt-2 max-w-prose text-sm text-ink-soft">{lede}</p> : null}
      <div className="mt-5">{children}</div>
    </section>
  );
}
