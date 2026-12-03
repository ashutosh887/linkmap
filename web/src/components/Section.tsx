import type { ReactNode } from 'react';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';

export const CONTAINER = 'mx-auto w-full max-w-6xl px-4 sm:px-6';

export const H2 = 'text-2xl font-bold tracking-[-0.018em] sm:text-title';

interface SectionProps {
  id: string;
  title: ReactNode;
  lede?: ReactNode;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}

export function Section({ id, title, lede, action, className, children }: SectionProps) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={cn(CONTAINER, className)}>
      <Separator className="bg-foreground" />
      <div className="py-10 sm:py-12">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
          <div className="max-w-[68ch]">
            <h2 id={`${id}-title`} className={H2}>{title}</h2>
            {lede ? <p className="mt-3 text-muted-foreground">{lede}</p> : null}
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
        <div className="mt-6">{children}</div>
      </div>
    </section>
  );
}

export function WithNote({ note, className, children }: { note: ReactNode; className?: string; children: ReactNode }) {
  return (
    <div className={cn('grid gap-x-10 gap-y-2 lg:grid-cols-[minmax(0,1fr)_12rem]', className)}>
      <div className="min-w-0">{children}</div>
      <aside className="text-sm text-muted-foreground lg:border-l lg:border-border lg:pl-4">{note}</aside>
    </div>
  );
}
