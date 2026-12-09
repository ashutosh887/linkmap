import { lazy, Suspense, useEffect, useState } from 'react';
import { CompassIcon } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { TOUR_PATH } from './path';
import { tourDismissed } from './steps';

const Tour = lazy(() => import('./Tour'));

export function TourLink({ className }: { className?: string }) {
  return (
    <Link to={TOUR_PATH} data-testid="tour-start" className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'h-12 gap-2 px-5 text-base', className)}>
      <CompassIcon />
      Take the tour
    </Link>
  );
}

export function TourLauncher({ ready, inline = false }: { ready: boolean; inline?: boolean }) {
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(tourDismissed);
  const requested = params.get('tour') === '1';

  useEffect(() => {
    if (!ready || !requested) return;
    setOpen(true);
    const next = new URLSearchParams(params);
    next.delete('tour');
    setParams(next, { replace: true });
  }, [ready, requested, params, setParams]);

  if (!ready) return null;
  return (
    <>
      <div className={inline ? undefined : 'mb-3 flex justify-end'}>
        <Button type="button" variant={dismissed ? 'ghost' : 'outline'} size="sm" data-testid="tour-start" aria-label={inline ? 'Take the tour' : undefined} className="h-11 gap-1.5" onClick={() => setOpen(true)}>
          <CompassIcon />
          {inline ? <><span className="sm:hidden">Tour</span><span className="hidden sm:inline">Take the tour</span></> : dismissed ? 'Take the tour' : 'Take the tour of a real memo'}
        </Button>
      </div>
      {open ? (
        <Suspense fallback={null}>
          <Tour onClose={() => { setOpen(false); setDismissed(true); }} />
        </Suspense>
      ) : null}
    </>
  );
}
