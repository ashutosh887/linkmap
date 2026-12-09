import { Link } from 'react-router-dom';
import { GlobeIcon } from 'lucide-react';
import { LEI_SHAPE } from './client';

export function GlobalLookupHint({ query }: { query: string }) {
  const text = query.trim();
  const lei = text.toUpperCase();
  if (LEI_SHAPE.test(lei)) {
    return (
      <p data-testid="global-hint" className="mt-3 flex items-center gap-2 rounded-md border border-primary/30 bg-accent px-3 py-2 text-sm">
        <GlobeIcon className="size-4 text-primary" />
        <span>That is an LEI. <Link to={`/entity/${lei}`} className="font-medium text-primary underline underline-offset-2">Open the LEI memo for {lei}</Link></span>
      </p>
    );
  }
  if (text.length < 3) return null;
  return (
    <p data-testid="global-hint" className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
      <GlobeIcon className="size-4" />
      <span>Not a UK company? <Link to={`/entity?q=${encodeURIComponent(text)}`} className="text-primary underline underline-offset-2">Check &quot;{text}&quot; through its declared GLEIF parents</Link></span>
    </p>
  );
}
