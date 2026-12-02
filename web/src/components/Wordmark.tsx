import { cn } from '@/lib/utils';

export function LinkMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('size-7', className)} aria-hidden="true">
      <rect x="2" y="3" width="11" height="9" rx="1" fill="none" stroke="currentColor" strokeWidth="2.2" />
      <rect x="2" y="20" width="11" height="9" rx="1" fill="none" stroke="currentColor" strokeWidth="2.2" />
      <rect x="19" y="11.5" width="11" height="9" rx="1" fill="currentColor" />
      <path d="M13 7.5h2.5a3 3 0 0 1 3 3v1M13 24.5h2.5a3 3 0 0 0 3-3v-1" fill="none" stroke="currentColor" strokeWidth="2.2" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2 font-heading text-[1.35rem] font-semibold tracking-tight', className)}>
      <LinkMark />
      LinkMap
    </span>
  );
}
