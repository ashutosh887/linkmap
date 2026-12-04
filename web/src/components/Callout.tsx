import type { ReactNode } from 'react';
import { CircleAlertIcon, InfoIcon, TriangleAlertIcon } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { cn } from '@/lib/utils';

export type CalloutTone = 'note' | 'caution' | 'danger';

const TONE: Record<CalloutTone, string> = {
  note: 'bg-muted/40',
  caution: 'border-caution/25 bg-caution-soft *:[svg]:text-caution',
  danger: 'border-danger/25 bg-danger-soft *:[svg]:text-danger',
};

const TITLE: Record<CalloutTone, string> = { note: 'text-foreground', caution: 'text-caution', danger: 'text-danger' };

const ICON: Record<CalloutTone, typeof InfoIcon> = { note: InfoIcon, caution: TriangleAlertIcon, danger: CircleAlertIcon };

interface CalloutProps {
  tone?: CalloutTone;
  title?: ReactNode;
  role?: 'note' | 'alert' | 'status';
  className?: string;
  'data-testid'?: string;
  children: ReactNode;
}

export function Callout({ tone = 'note', title, role = 'note', className, 'data-testid': testId, children }: CalloutProps) {
  const Icon = ICON[tone];
  return (
    <Alert role={role} data-testid={testId} data-tone={tone} className={cn('gap-y-1 px-4 py-3 leading-relaxed', TONE[tone], className)}>
      <Icon aria-hidden="true" />
      {title ? <AlertTitle className={cn('font-semibold', TITLE[tone])}>{title}</AlertTitle> : null}
      <AlertDescription className={cn('text-foreground/85 [&_p:not(:last-child)]:mb-1')}>{children}</AlertDescription>
    </Alert>
  );
}
