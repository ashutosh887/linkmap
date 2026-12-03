import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type CalloutTone = 'note' | 'caution' | 'danger';

const TONE: Record<CalloutTone, string> = {
  note: 'border-border-strong',
  caution: 'border-caution',
  danger: 'border-danger',
};

const TITLE: Record<CalloutTone, string> = { note: 'text-foreground', caution: 'text-caution', danger: 'text-danger' };

interface CalloutProps {
  tone?: CalloutTone;
  title?: ReactNode;
  role?: 'note' | 'alert' | 'status';
  className?: string;
  'data-testid'?: string;
  children: ReactNode;
}

export function Callout({ tone = 'note', title, role = 'note', className, 'data-testid': testId, children }: CalloutProps) {
  return (
    <div role={role} data-testid={testId} data-tone={tone} className={cn('border-l-[3px] py-1 pl-4 text-sm leading-relaxed', TONE[tone], className)}>
      {title ? <p className={cn('font-bold', TITLE[tone])}>{title}</p> : null}
      <div className={cn(title && 'mt-1', 'text-foreground')}>{children}</div>
    </div>
  );
}
