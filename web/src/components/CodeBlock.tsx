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
      <pre tabIndex={0} className="overflow-x-auto rounded-lg bg-muted py-3 pr-12 pl-4 whitespace-pre-wrap [overflow-wrap:anywhere] font-mono text-sm leading-relaxed text-foreground"><code>{code}</code></pre>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={label ? `Copy ${label}` : 'Copy command'}
        onClick={() => void copy()}
        className="absolute top-0 right-0 size-11 text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        {copied ? <CheckIcon /> : <CopyIcon />}
      </Button>
    </div>
  );
}
