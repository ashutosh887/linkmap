import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type StampTone = 'blocked' | 'possible' | 'clear' | 'neutral';

const TONES: Record<StampTone, string> = {
  blocked: 'text-stamp border-stamp bg-stamp-tint',
  possible: 'text-review border-review bg-review-tint',
  clear: 'text-clear border-clear bg-clear-tint',
  neutral: 'text-ink-soft border-ink-soft bg-muted',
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
    <span
      data-tone={tone}
      className={cn(
        'inline-flex items-center rounded-md border font-sans font-semibold leading-none',
        size === 'lg' ? 'px-3 py-2 text-lg' : 'px-2 py-1 text-sm',
        animate && 'motion-safe:animate-[ink-down_240ms_ease-out_both]',
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
