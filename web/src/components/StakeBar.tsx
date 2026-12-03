import { cn } from '@/lib/utils';

interface StakeBarProps {
  low: number;
  high: number;
  size?: 'sm' | 'md';
  className?: string;
  showScale?: boolean;
  delay?: number;
}

function clamp(value: number) {
  return Math.min(100, Math.max(0, value));
}

export function StakeScale({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn('relative h-4 text-xs text-muted-foreground tabular-nums', className)}>
      <span className="absolute left-0">0</span>
      <span className="absolute left-1/4 -translate-x-1/2">25</span>
      <span className="absolute left-1/2 -translate-x-1/2 font-semibold text-foreground">50</span>
      <span className="absolute right-0">100%</span>
    </div>
  );
}

export function StakeBar({ low, high, size = 'md', className, showScale = false, delay }: StakeBarProps) {
  const start = clamp(Math.min(low, high));
  const end = clamp(Math.max(low, high));
  const width = Math.max(end - start, 1);
  const label =
    start === end ? `Holds ${start} percent` : `Holds ${start} to ${end} percent`;

  return (
    <div className={cn('w-full', className)}>
      {showScale ? <StakeScale className="mb-1" /> : null}
      <div
        role="img"
        aria-label={label}
        className={cn('relative w-full overflow-hidden rounded-[2px] bg-muted', size === 'md' ? 'h-2.5' : 'h-2')}
      >
        <div className="absolute inset-y-0 right-0 w-1/2 bg-foreground/[0.07]" />
        <div
          className={cn('absolute inset-y-0 bg-primary', delay !== undefined && 'fill-x')}
          style={{ left: `${start}%`, width: `${Math.min(width, 100 - start)}%`, animationDelay: delay !== undefined ? `${delay}ms` : undefined }}
        />
        <div className="absolute inset-y-0 left-1/4 w-px bg-foreground/35" />
        <div className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-foreground/80" />
      </div>
    </div>
  );
}
