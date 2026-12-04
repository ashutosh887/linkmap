import { useState } from 'react';
import { CheckIcon, CopyIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface CodeBlockProps {
  code: string;
  label?: string;
  title?: string;
  className?: string;
}

export function CodeBlock({ code, label, title, className }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  const copyButton = (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={label ? `Copy ${label}` : 'Copy command'}
      onClick={() => void copy()}
      className={cn('size-11 text-muted-foreground hover:bg-muted hover:text-foreground', !title && 'absolute top-0 right-0')}
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
    </Button>
  );
  return (
    <div className={cn('relative min-w-0 max-w-full overflow-hidden rounded-lg border border-border bg-muted/50', className)}>
      {title ? (
        <div className="flex items-center justify-between border-b border-border pl-4">
          <span className="truncate font-mono text-xs text-muted-foreground">{title}</span>
          {copyButton}
        </div>
      ) : null}
      <pre tabIndex={0} className={cn('overflow-x-auto py-3 pl-4 whitespace-pre-wrap [overflow-wrap:anywhere] font-mono text-[0.8125rem] leading-relaxed text-foreground', title ? 'pr-4' : 'pr-12')}><code>{code}</code></pre>
      {title ? null : copyButton}
    </div>
  );
}
