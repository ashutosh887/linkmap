import { cn } from '@/lib/utils';

export function LinkMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('size-6', className)} aria-hidden="true">
      <rect x="3" y="4" width="10" height="8" fill="none" stroke="currentColor" strokeWidth="2" />
      <rect x="3" y="20" width="10" height="8" fill="none" stroke="currentColor" strokeWidth="2" />
      <rect x="19" y="12" width="10" height="8" fill="currentColor" />
      <path d="M13 8h3a3 3 0 0 1 3 3v1M13 24h3a3 3 0 0 0 3-3v-1" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2 font-heading text-xl font-semibold tracking-tight', className)}>
      <LinkMark />
      LinkMap
    </span>
  );
}
