import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export const CONTAINER = 'mx-auto w-full max-w-6xl px-4 sm:px-6';

export const H2 = 'text-2xl font-semibold tracking-tight sm:text-3xl';

interface SectionHeadProps {
  id: string;
  title: ReactNode;
  lede?: ReactNode;
  action?: ReactNode;
}

export function SectionHead({ id, title, lede, action }: SectionHeadProps) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
      <div className="max-w-[64ch]">
        <h2 id={`${id}-title`} className={H2}>{title}</h2>
        {lede ? <p className="mt-3 text-base text-muted-foreground sm:text-lg">{lede}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

interface SectionProps extends SectionHeadProps {
  className?: string;
  children: ReactNode;
}

export function Section({ id, title, lede, action, className, children }: SectionProps) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={cn(CONTAINER, 'py-12 sm:py-16', className)}>
      <SectionHead id={id} title={title} lede={lede} action={action} />
      <div className="mt-8 sm:mt-10">{children}</div>
    </section>
  );
}
