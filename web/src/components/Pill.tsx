import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type PillTone = 'neutral' | 'blocked' | 'possible' | 'clear';
export type StampTone = PillTone;

export const TONE: Record<PillTone, string> = {
  neutral: 'border-border bg-background text-foreground',
  blocked: 'border-danger/20 bg-danger-soft text-danger',
  possible: 'border-caution/25 bg-caution-soft text-caution',
  clear: 'border-success/20 bg-success-soft text-success',
};

interface PillProps {
  tone?: PillTone;
  size?: 'sm' | 'md';
  className?: string;
  children: ReactNode;
}

export function Pill({ tone = 'neutral', size = 'md', className, children }: PillProps) {
  return (
    <Badge variant="outline" data-tone={tone} className={cn(size === 'sm' ? 'h-5 text-xs' : 'h-6 px-2.5 text-xs', TONE[tone], className)}>
      {children}
    </Badge>
  );
}

interface StampProps {
  tone: StampTone;
  size?: 'md' | 'lg';
  animate?: boolean;
  className?: string;
  children: ReactNode;
}

export function Stamp({ tone, size = 'md', className, children }: StampProps) {
  return (
    <Badge
      variant="outline"
      data-tone={tone}
      className={cn(
        'h-auto max-w-full rounded-md font-semibold whitespace-normal',
        size === 'lg' ? 'min-h-8 px-3 py-1 text-sm' : 'min-h-6 px-2.5 py-0.5 text-xs',
        TONE[tone],
        className,
      )}
    >
      {children}
    </Badge>
  );
}

export function FilterPill({ active, count, className, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { active: boolean; count?: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cn(buttonVariants({ variant: active ? 'secondary' : 'outline' }), 'min-h-11 gap-2 rounded-full px-4', active && 'border-foreground/15 text-foreground', className)}
      {...props}
    >
      {children}
      {count !== undefined ? (
        <span className={cn('num min-w-5 text-center text-xs', active ? 'text-foreground' : 'text-muted-foreground')}>{count}</span>
      ) : null}
    </button>
  );
}
