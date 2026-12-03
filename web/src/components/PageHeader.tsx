import type { ReactNode } from 'react';
import { CONTAINER, Eyebrow } from '@/components/Section';
import { cn } from '@/lib/utils';

interface PageHeaderProps {
  title: string;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}

export function PageHeader({ title, eyebrow, actions, children }: PageHeaderProps) {
  return (
    <header className="border-b border-border">
      <div className={cn(CONTAINER, 'pt-12 pb-10 sm:pt-20 sm:pb-14')}>
        {eyebrow ? <Eyebrow className="enter">{eyebrow}</Eyebrow> : null}
        <h1 className="enter max-w-[22ch] text-4xl font-semibold tracking-[-0.03em] sm:text-5xl">{title}</h1>
        {children ? <div className="enter mt-5 max-w-[64ch] text-lead text-muted-foreground" style={{ animationDelay: '60ms' }}>{children}</div> : null}
        {actions ? <div className="enter mt-8 flex flex-wrap items-center gap-3" style={{ animationDelay: '120ms' }}>{actions}</div> : null}
      </div>
    </header>
  );
}
