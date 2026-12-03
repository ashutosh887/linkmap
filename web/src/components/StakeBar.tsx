import { cn } from '@/lib/utils';

interface StakeBarProps {
  low: number;
  high: number;
  size?: 'sm' | 'md';
  className?: string;
  showScale?: boolean;
}

function clamp(value: number) {
  return Math.min(100, Math.max(0, value));
}

export function StakeBar({ low, high, size = 'md', className, showScale = false }: StakeBarProps) {
  const start = clamp(Math.min(low, high));
  const end = clamp(Math.max(low, high));
  const width = Math.max(end - start, 1);
  const label =
    start === end ? `Holds ${start} percent` : `Holds ${start} to ${end} percent`;

  return (
    <div className={cn('w-full', className)}>
      <div
        role="img"
        aria-label={label}
        className={cn(
          'relative w-full overflow-hidden rounded-full bg-muted',
          size === 'md' ? 'h-4' : 'h-2.5',
        )}
      >
        <div className="absolute inset-y-0 right-0 w-1/2 bg-marker/70" />
        <div
          className="absolute inset-y-0 rounded-full bg-primary"
          style={{ left: `${start}%`, width: `${Math.min(width, 100 - start)}%` }}
        />
        <div className="absolute inset-y-0 left-1/4 w-px bg-foreground/50" />
        <div className="absolute inset-y-0 left-1/2 w-0.5 bg-foreground" />
      </div>
      {showScale ? (
        <div
          aria-hidden="true"
          className="relative mt-1 h-4 text-xs text-muted-foreground tabular-nums"
        >
          <span className="absolute left-0">0</span>
          <span className="absolute left-1/4 -translate-x-1/2">25</span>
          <span className="absolute left-1/2 -translate-x-1/2 font-medium text-foreground">50</span>
          <span className="absolute right-0">100%</span>
        </div>
      ) : null}
    </div>
  );
}
