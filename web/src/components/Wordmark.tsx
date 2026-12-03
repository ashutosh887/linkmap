import { cn } from '@/lib/utils';

export function LinkMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('size-7 text-primary', className)} aria-hidden="true">
      <path d="M8 9.5 16 16M8 22.5 16 16M16 16h8" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="7" cy="8.5" r="3.75" fill="var(--background)" stroke="currentColor" strokeWidth="2.5" />
      <circle cx="7" cy="23.5" r="3.75" fill="var(--background)" stroke="currentColor" strokeWidth="2.5" />
      <circle cx="25" cy="16" r="4.5" fill="currentColor" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2 font-heading text-xl font-bold tracking-tight', className)}>
      <LinkMark />
      LinkMap
    </span>
  );
}
