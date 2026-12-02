import { Link } from 'react-router-dom';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export default function NotFound() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-24 text-center sm:px-6">
      <h1 className="font-heading text-4xl font-semibold">No such page</h1>
      <p className="mt-3 text-ink-soft">The address does not match a page on this site.</p>
      <Link to="/" className={cn(buttonVariants({ size: 'lg' }), 'mt-6 h-11 px-5')}>Back to the start</Link>
    </div>
  );
}
