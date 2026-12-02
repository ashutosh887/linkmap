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
        'inline-flex -rotate-[1.5deg] items-center border-2 font-heading font-semibold leading-none tracking-[0.02em] outline-1 -outline-offset-[5px] outline-current/45',
        size === 'lg' ? 'px-4 py-2.5 text-2xl' : 'px-2.5 py-1.5 text-base',
        animate && 'motion-safe:animate-[ink-down_380ms_cubic-bezier(.2,.8,.3,1)_both]',
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
