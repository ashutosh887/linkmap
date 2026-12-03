import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

export type StampTone = 'blocked' | 'possible' | 'clear' | 'neutral';

const TONES: Record<StampTone, string> = {
  blocked: 'border-danger/30 bg-danger-soft text-danger',
  possible: 'border-caution/30 bg-caution-soft text-caution',
  clear: 'border-success/30 bg-success-soft text-success',
  neutral: 'border-border bg-muted text-muted-foreground',
};

interface StampProps {
  tone: StampTone;
  children: ReactNode;
  size?: 'md' | 'lg';
  animate?: boolean;
  className?: string;
}

export function Stamp({ tone, children, size = 'md', animate = false, className }: StampProps) {
  return (
    <Badge
      data-tone={tone}
      variant="outline"
      className={cn(
        'font-semibold',
        size === 'lg' ? 'h-9 rounded-lg px-3 text-base' : 'h-7 px-2.5 text-sm',
        animate && 'motion-safe:animate-[ink-down_240ms_ease-out_both]',
        TONES[tone],
        className,
      )}
    >
      {children}
    </Badge>
  );
}
