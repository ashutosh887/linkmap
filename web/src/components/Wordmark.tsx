import { cn } from '@/lib/utils';
import linkMarkSource from '../../brand/linkmark.svg?raw';

const linkMarkShapes = linkMarkSource.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');

export function LinkMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={cn('size-7 text-primary', className)}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: linkMarkShapes }}
    />
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2 font-heading text-xl font-semibold tracking-[-0.02em]', className)}>
      <LinkMark />
      LinkMap
    </span>
  );
}
