import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type PillTone = 'neutral' | 'brand' | 'blocked' | 'possible' | 'clear';

const TONE: Record<PillTone, string> = {
  neutral: 'border-border bg-card text-foreground',
  brand: 'border-primary/25 bg-accent text-accent-foreground',
  blocked: 'border-danger/35 bg-danger-soft text-danger',
  possible: 'border-caution/35 bg-caution-soft text-caution',
  clear: 'border-success/35 bg-success-soft text-success',
};

const BASE = 'inline-flex shrink-0 items-center gap-1.5 rounded-full border font-medium whitespace-nowrap';

export function Pill({ tone = 'neutral', dot = false, className, children }: { tone?: PillTone; dot?: boolean; className?: string; children: ReactNode }) {
  return (
    <span data-tone={tone} className={cn(BASE, 'h-7 px-3 text-sm', TONE[tone], className)}>
      {dot ? <span aria-hidden="true" className="size-1.5 rounded-full bg-current" /> : null}
      {children}
    </span>
  );
}

export function CountPill({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn(BASE, 'num h-6 min-w-6 justify-center border-border bg-muted px-2 text-xs text-foreground', className)}>{children}</span>;
}

export function FilterPill({ active, className, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { active: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cn(
        BASE,
        'min-h-11 px-4 text-sm transition-colors',
        active ? 'border-foreground bg-foreground text-background' : 'border-border bg-card text-foreground hover:border-foreground/40',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}
