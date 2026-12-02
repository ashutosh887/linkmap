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
      <pre className="overflow-x-auto rounded-md bg-teal-deep py-3 pr-12 pl-4 whitespace-pre-wrap [overflow-wrap:anywhere] font-mono text-[0.82rem] leading-relaxed text-[#d7e5e1]"><code>{code}</code></pre>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={label ? `Copy ${label}` : 'Copy command'}
        onClick={() => void copy()}
        className="absolute top-1.5 right-1.5 text-[#b4cbc5] hover:bg-white/10 hover:text-white"
      >
        {copied ? <CheckIcon /> : <CopyIcon />}
      </Button>
    </div>
  );
}
