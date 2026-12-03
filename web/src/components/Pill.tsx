import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { CircleCheck, CircleHelp, OctagonX, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';

export type PillTone = 'neutral' | 'blocked' | 'possible' | 'clear';
export type StampTone = PillTone;

const TONE: Record<PillTone, string> = {
  neutral: 'border-border bg-card text-foreground',
  blocked: 'border-danger/30 bg-danger-soft text-danger',
  possible: 'border-caution/30 bg-caution-soft text-caution',
  clear: 'border-success/30 bg-success-soft text-success',
};

const ICONS: Record<StampTone, typeof OctagonX> = { blocked: OctagonX, possible: TriangleAlert, clear: CircleCheck, neutral: CircleHelp };

const BASE = 'inline-flex w-fit shrink-0 items-center gap-1.5 rounded-sm border font-medium whitespace-nowrap';

interface PillProps {
  tone?: PillTone;
  size?: 'sm' | 'md';
  className?: string;
  children: ReactNode;
}

export function Pill({ tone = 'neutral', size = 'md', className, children }: PillProps) {
  return (
    <span data-tone={tone} className={cn(BASE, size === 'sm' ? 'h-6 px-2 text-xs' : 'h-7 px-2.5 text-sm', TONE[tone], className)}>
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
  const Icon = ICONS[tone];
  return (
    <span
      data-tone={tone}
      className={cn(
        BASE,
        'font-semibold',
        tone === 'neutral' && 'bg-muted',
        size === 'lg' ? 'min-h-11 w-full justify-start gap-2 rounded-md px-3 py-2 text-lg whitespace-normal [&>svg]:size-5' : 'h-7 px-2.5 text-sm [&>svg]:size-4',
        animate && 'motion-safe:animate-[ink-down_240ms_ease-out_both]',
        TONE[tone],
        className,
      )}
    >
      <Icon aria-hidden="true" className="shrink-0" />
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
        active ? 'border-foreground bg-foreground text-background' : 'border-border bg-card text-foreground hover:border-border-strong hover:bg-subtle',
        className,
      )}
      {...props}
    >
      {children}
      {count !== undefined ? (
        <span className={cn('num min-w-5 rounded-sm px-1.5 text-center text-xs', active ? 'bg-background/15' : 'bg-muted text-muted-foreground')}>{count}</span>
      ) : null}
    </button>
  );
}
