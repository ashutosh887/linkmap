import type { ReactNode } from 'react';
import { CircleCheck, CircleHelp, OctagonX, TriangleAlert } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

export type StampTone = 'blocked' | 'possible' | 'clear' | 'neutral';

const TONES: Record<StampTone, string> = {
  blocked: 'border-danger/40 bg-danger-soft text-danger',
  possible: 'border-caution/40 bg-caution-soft text-caution',
  clear: 'border-success/40 bg-success-soft text-success',
  neutral: 'border-border bg-muted text-foreground',
};

const ICONS = { blocked: OctagonX, possible: TriangleAlert, clear: CircleCheck, neutral: CircleHelp };

interface StampProps {
  tone: StampTone;
  children: ReactNode;
  size?: 'md' | 'lg';
  animate?: boolean;
  className?: string;
}

export function Stamp({ tone, children, size = 'md', animate = false, className }: StampProps) {
  const Icon = ICONS[tone];
  return (
    <Badge
      data-tone={tone}
      variant="outline"
      className={cn(
        'font-semibold',
        size === 'lg' ? 'h-auto min-h-11 w-full justify-start gap-2 rounded-lg px-3 py-2 text-lg whitespace-normal [&>svg]:size-5!' : 'h-7 gap-1.5 rounded-full px-3 text-sm [&>svg]:size-4!',
        animate && 'motion-safe:animate-[ink-down_240ms_ease-out_both]',
        TONES[tone],
        className,
      )}
    >
      <Icon aria-hidden="true" />
      {children}
    </Badge>
  );
}
