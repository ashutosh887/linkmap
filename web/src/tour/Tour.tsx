import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { XIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { TOUR_STEPS, rememberTourDismissed } from './steps';

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

const PAD = 6;
const CARD_WIDTH = 340;

const presentSteps = () => TOUR_STEPS.filter((step) => document.querySelector(step.target));

export default function Tour({ onClose }: { onClose: () => void }) {
  const [steps] = useState(presentSteps);
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const opener = useRef<Element | null>(document.activeElement);
  const step = steps[index];

  const close = useCallback(() => {
    rememberTourDismissed();
    onClose();
    if (opener.current instanceof HTMLElement) opener.current.focus();
  }, [onClose]);

  const measure = useCallback(() => {
    const element = step ? document.querySelector(step.target) : null;
    if (!element) return setBox(null);
    const rect = element.getBoundingClientRect();
    const height = Math.min(rect.height, window.innerHeight - 2 * PAD);
    setBox({ top: rect.top - PAD, left: rect.left - PAD, width: rect.width + 2 * PAD, height: height + 2 * PAD });
  }, [step]);

  useLayoutEffect(() => {
    const element = step ? document.querySelector(step.target) : null;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    element?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    measure();
    const timer = window.setTimeout(measure, 450);
    next.current?.focus({ preventScroll: true });
    return () => window.clearTimeout(timer);
  }, [step, measure]);

  useEffect(() => {
    window.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
    };
  }, [measure]);

  useEffect(() => {
    if (!steps.length) close();
  }, [steps.length, close]);

  if (!step) return null;
  const last = index === steps.length - 1;
  const forward = () => (last ? close() : setIndex(index + 1));
  const back = () => setIndex(Math.max(0, index - 1));

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      forward();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      back();
    } else if (event.key === 'Tab') {
      const focusable = [...(card.current?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? [])];
      const first = focusable.at(0);
      const end = focusable.at(-1);
      if (!first || !end) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        end.focus();
      } else if (!event.shiftKey && document.activeElement === end) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  const narrow = window.innerWidth < 640;
  const below = box ? box.top + box.height + 12 : 80;
  const fitsBelow = box ? below + 220 < window.innerHeight : true;
  const cardStyle: React.CSSProperties = narrow
    ? { left: 12, right: 12, bottom: 12 }
    : {
      left: Math.max(12, Math.min((box?.left ?? 12), window.innerWidth - CARD_WIDTH - 12)),
      top: fitsBelow ? Math.max(72, below) : Math.max(72, (box?.top ?? 80) - 232),
      width: CARD_WIDTH,
    };

  return (
    <div data-testid="tour" className="fixed inset-0 z-[60]" onKeyDown={onKeyDown}>
      <div className="absolute inset-0" aria-hidden="true" onClick={close} />
      {box ? (
        <div
          aria-hidden="true"
          data-testid="tour-highlight"
          className="pointer-events-none absolute rounded-lg ring-2 ring-primary shadow-[0_0_0_9999px] shadow-foreground/55 motion-safe:transition-all motion-safe:duration-300"
          style={box}
        />
      ) : (
        <div aria-hidden="true" className="absolute inset-0 bg-foreground/55" />
      )}
      <Card
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        className="absolute shadow-lg"
        style={cardStyle}
      >
        <CardHeader>
          <p className="text-sm font-medium text-primary" aria-live="polite">Step {index + 1} of {steps.length}</p>
          <CardTitle><h2 id="tour-title" className="text-xl">{step.title}</h2></CardTitle>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Close the tour" onClick={close} className="absolute top-3 right-3">
            <XIcon />
          </Button>
        </CardHeader>
        <CardContent>
          <p id="tour-body" className="text-sm leading-relaxed text-muted-foreground">{step.body}</p>
        </CardContent>
        <CardFooter className="justify-between gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={close}>Skip</Button>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={back} disabled={index === 0}>Back</Button>
            <Button ref={next} type="button" size="sm" data-testid="tour-next" onClick={forward}>{last ? 'Done' : 'Next'}</Button>
          </div>
        </CardFooter>
      </Card>
    </div>
  );
}
