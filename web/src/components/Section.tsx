import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export const CONTAINER = 'mx-auto w-full max-w-6xl px-4 sm:px-6';

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn('mb-3 text-sm font-medium text-primary', className)}>{children}</p>;
}

interface SectionProps {
  id?: string;
  labelledBy?: string;
  band?: boolean;
  className?: string;
  children: ReactNode;
}

export function Section({ id, labelledBy, band = false, className, children }: SectionProps) {
  return (
    <section id={id} aria-labelledby={labelledBy} className={cn(band && 'border-y border-border bg-card')}>
      <div className={cn(CONTAINER, 'py-16 sm:py-24', className)}>{children}</div>
    </section>
  );
}

interface SectionHeaderProps {
  id?: string;
  eyebrow?: ReactNode;
  title: ReactNode;
  lede?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function SectionHeader({ id, eyebrow, title, lede, action, className }: SectionHeaderProps) {
  return (
    <div className={cn('flex flex-wrap items-end justify-between gap-x-8 gap-y-4', className)}>
      <div className="max-w-2xl">
        {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
        <h2 id={id} className="text-3xl font-semibold tracking-[-0.025em] sm:text-title">{title}</h2>
        {lede ? <p className="mt-4 text-lead text-muted-foreground">{lede}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
