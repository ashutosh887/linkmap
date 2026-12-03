import type { ReactNode } from 'react';
import { Separator } from '@/components/ui/separator';

interface Props {
  id: string;
  title: string;
  lede?: ReactNode;
  testId?: string;
  divider?: boolean;
  children: ReactNode;
}

export function MemoSection({ id, title, lede, testId, divider = true, children }: Props) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} data-testid={testId} className="scroll-mt-36 lg:scroll-mt-24">
      {divider ? <Separator className="mb-10" /> : null}
      <h3 id={`${id}-title`} className="font-heading text-2xl font-semibold tracking-tight">{title}</h3>
      {lede ? <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted-foreground">{lede}</p> : null}
      <div className="mt-6">{children}</div>
    </section>
  );
}
