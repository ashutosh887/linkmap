import { useEffect, useRef, useState } from 'react';
import { CheckIcon, CopyIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export function CopyButton({ text, label, children, hint }: { text: string; label: string; children: string; hint?: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number>(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1600);
  };
  const button = (
    <Button type="button" variant="outline" size="sm" className="h-11 gap-2 px-3" aria-label={`${children} ${label}`} onClick={() => void copy()} />
  );
  return (
    <Tooltip>
      <TooltipTrigger render={button}>
        {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
        <span aria-live="polite">{copied ? 'Copied' : children}</span>
      </TooltipTrigger>
      <TooltipContent className="max-w-sm font-mono break-all">{hint ?? text}</TooltipContent>
    </Tooltip>
  );
}
