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
    <header className="border-b border-foreground">
      <div className={cn(CONTAINER, 'pt-10 pb-8 sm:pt-14 sm:pb-10')}>
        {crumb ? <div className="mb-2 text-sm text-muted-foreground">{crumb}</div> : null}
        <h1 className="max-w-[24ch] text-[2rem] leading-[1.05] tracking-[-0.025em] sm:text-[2.75rem]">{title}</h1>
        {children ? <div className="mt-4 max-w-[68ch] text-lead text-muted-foreground">{children}</div> : null}
        {actions ? <div className="mt-6 flex flex-wrap items-center gap-3">{actions}</div> : null}
      </div>
    </header>
  );
}
