import { cn } from '@/lib/utils';
import linkMarkSource from '../../brand/linkmark.svg?raw';

const glyphShapes = linkMarkSource
  .replace(/^[\s\S]*?<svg[^>]*>/, '')
  .replace(/<\/svg>\s*$/, '')
  .replace(/style="fill:var\(--background,#[0-9a-fA-F]{6}\)" stroke="currentColor"/g, 'style="fill:var(--primary);stroke:var(--primary-foreground)"')
  .replace(/fill="none" stroke="currentColor"/g, 'style="fill:none;stroke:var(--primary-foreground)"')
  .replace(/fill="currentColor"/g, 'style="fill:var(--primary-foreground)"');
const linkMarkShapes = `<rect width="32" height="32" rx="4" style="fill:var(--primary)"/><g transform="translate(3.2 3.2) scale(0.8)">${glyphShapes}</g>`;

export function LinkMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={cn('size-7', className)}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: linkMarkShapes }}
    />
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2 font-heading text-xl font-extrabold tracking-[-0.02em]', className)}>
      <LinkMark />
      LinkMap
    </span>
  );
}
