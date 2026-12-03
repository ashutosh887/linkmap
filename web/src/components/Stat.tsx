import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function StatGrid({ children, className }: { children: ReactNode; className?: string }) {
  return <dl className={cn('grid gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-2 lg:grid-cols-4', className)}>{children}</dl>;
}

interface StatProps {
  value: ReactNode;
  label: ReactNode;
  source?: ReactNode;
  className?: string;
}

export function Stat({ value, label, source, className }: StatProps) {
  return (
    <div className={cn('flex flex-col bg-card p-6', className)}>
      <dt className="order-2 mt-2 text-sm text-muted-foreground">{label}</dt>
      <dd className="num order-1 text-4xl font-semibold tracking-[-0.03em]">{value}</dd>
      {source ? <dd className="order-3 mt-auto pt-4">{source}</dd> : null}
    </div>
  );
}
