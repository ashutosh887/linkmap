import type { ReactNode } from 'react';
import { CircleAlert, Info, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';

export type CalloutTone = 'note' | 'caution' | 'danger';

const TONE: Record<CalloutTone, string> = {
  note: 'border-border bg-subtle text-foreground [&>svg]:text-muted-foreground',
  caution: 'border-caution/30 bg-caution-soft text-caution',
  danger: 'border-danger/30 bg-danger-soft text-danger',
};

const ICONS: Record<CalloutTone, typeof Info> = { note: Info, caution: TriangleAlert, danger: CircleAlert };

interface CalloutProps {
  tone?: CalloutTone;
  title?: ReactNode;
  role?: 'note' | 'alert' | 'status';
  className?: string;
  'data-testid'?: string;
  children: ReactNode;
}

export function Callout({ tone = 'note', title, role = 'note', className, 'data-testid': testId, children }: CalloutProps) {
  const Icon = ICONS[tone];
  return (
    <div role={role} data-testid={testId} data-tone={tone} className={cn('grid grid-cols-[auto_1fr] gap-x-3 rounded-lg border px-4 py-3 text-sm leading-relaxed', TONE[tone], className)}>
      <Icon aria-hidden="true" className="mt-0.5 size-4" />
      <div className="min-w-0">
        {title ? <p className="font-semibold">{title}</p> : null}
        <div className={cn(title && 'mt-1', tone === 'note' && 'text-muted-foreground')}>{children}</div>
      </div>
    </div>
  );
}
