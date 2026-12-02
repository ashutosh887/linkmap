import { useState } from 'react';
import { CheckIcon, CopyIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function CodeBlock({ code, label }: { code: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  return (
    <div className="relative min-w-0 max-w-full">
      <pre className="overflow-x-auto rounded-md border border-rule bg-sheet py-3 pr-12 pl-4 whitespace-pre-wrap [overflow-wrap:anywhere] font-mono text-[0.8125rem] leading-relaxed text-ink"><code>{code}</code></pre>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={label ? `Copy ${label}` : 'Copy command'}
        onClick={() => void copy()}
        className="absolute top-0 right-0 size-11 text-ink-soft hover:bg-muted hover:text-ink"
      >
        {copied ? <CheckIcon /> : <CopyIcon />}
      </Button>
    </div>
  );
}
