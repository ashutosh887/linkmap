import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type PillTone = 'neutral' | 'blocked' | 'possible' | 'clear';
export type StampTone = PillTone;

const TONE: Record<PillTone, string> = {
  neutral: 'border-border-strong text-foreground',
  blocked: 'border-danger text-danger',
  possible: 'border-caution text-caution',
  clear: 'border-success text-success',
};

const BASE = 'inline-flex w-fit shrink-0 items-center gap-1.5 border bg-card font-semibold whitespace-nowrap';

interface PillProps {
  tone?: PillTone;
  size?: 'sm' | 'md';
  className?: string;
  children: ReactNode;
}

export function Pill({ tone = 'neutral', size = 'md', className, children }: PillProps) {
  return (
    <span data-tone={tone} className={cn(BASE, 'rounded-sm', size === 'sm' ? 'h-6 px-1.5 text-xs' : 'h-7 px-2 text-sm', TONE[tone], className)}>
      {children}
    </span>
  );
}

interface StampProps {
  tone: StampTone;
  size?: 'md' | 'lg';
  animate?: boolean;
  className?: string;
  children: ReactNode;
}

export function Stamp({ tone, size = 'md', animate = false, className, children }: StampProps) {
  return (
    <span
      data-tone={tone}
      className={cn(
        BASE,
        'rounded-[3px] border-2 font-bold tracking-[0.01em]',
        size === 'lg' ? 'min-h-11 max-w-full px-3 py-1.5 text-base leading-tight whitespace-normal sm:text-lg' : 'min-h-7 max-w-full px-2 text-sm whitespace-normal',
        animate && 'motion-safe:animate-[ink-down_220ms_ease-out_both]',
        TONE[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function FilterPill({ active, count, className, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { active: boolean; count?: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cn(
        'inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md border px-3.5 text-sm font-medium whitespace-nowrap transition-colors duration-150',
        active ? 'border-foreground bg-foreground text-background' : 'border-border bg-card text-foreground hover:border-foreground',
        className,
      )}
      {...props}
    >
      {children}
      {count !== undefined ? (
        <span className={cn('num min-w-5 text-center text-xs', active ? 'text-background/80' : 'text-muted-foreground')}>{count}</span>
      ) : null}
    </button>
  );
}
