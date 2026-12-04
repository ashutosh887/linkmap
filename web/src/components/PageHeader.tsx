import type { ReactNode } from 'react';
import { CONTAINER } from '@/components/Section';
import { cn } from '@/lib/utils';

interface PageHeaderProps {
  title: string;
  crumb?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}

export function PageHeader({ title, crumb, actions, children }: PageHeaderProps) {
  return (
    <header className={cn(CONTAINER, 'pt-12 pb-2 sm:pt-16 lg:pt-20')}>
      {crumb ? <div className="mb-3 text-sm text-muted-foreground">{crumb}</div> : null}
      <h1 className="max-w-[24ch] text-4xl font-semibold tracking-tight [overflow-wrap:anywhere] sm:text-5xl">{title}</h1>
      {children ? <div className="mt-5 max-w-[64ch] text-lg text-muted-foreground">{children}</div> : null}
      {actions ? <div className="mt-8 flex flex-wrap items-center gap-3">{actions}</div> : null}
    </header>
  );
}
