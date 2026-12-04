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
const GAP = 12;
const CARD_WIDTH = 340;

const presentSteps = () => TOUR_STEPS.filter((step) => document.querySelector(step.target));

const stickyOffset = () => {
  let offset = 0;
  for (const element of document.querySelectorAll<HTMLElement>('header, nav')) {
    const style = window.getComputedStyle(element);
    if (style.position !== 'sticky' && style.position !== 'fixed') continue;
    const top = Number.parseFloat(style.top);
    if (Number.isNaN(top) || top > 200) continue;
    offset = Math.max(offset, top + element.offsetHeight);
  }
  return offset;
};

const isNarrow = () => window.innerWidth < 640;

const roomBeside = (rect: DOMRect) => rect.right + GAP + CARD_WIDTH <= window.innerWidth - GAP || rect.left - GAP - CARD_WIDTH >= GAP;

const reserveBelow = (rect: DOMRect, cardHeight: number) => (isNarrow() || !roomBeside(rect) ? cardHeight + 2 * GAP + PAD : PAD);

export default function Tour({ onClose }: { onClose: () => void }) {
  const [steps] = useState(presentSteps);
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [cardHeight, setCardHeight] = useState(240);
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
    const top = Math.max(rect.top, stickyOffset());
    const floor = window.innerHeight - reserveBelow(rect, card.current?.offsetHeight ?? 240);
    const bottom = Math.min(rect.bottom, floor);
    if (bottom <= top) return setBox(null);
    setBox({ top: top - PAD, left: rect.left - PAD, width: rect.width + 2 * PAD, height: bottom - top + 2 * PAD });
    if (card.current) setCardHeight(card.current.offsetHeight);
  }, [step]);

  useLayoutEffect(() => {
    const element = step ? document.querySelector(step.target) : null;
    if (element) {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const rect = element.getBoundingClientRect();
      const offset = stickyOffset();
      const reserve = reserveBelow(rect, card.current?.offsetHeight ?? 240);
      const room = window.innerHeight - offset - reserve;
      const lift = rect.height < room ? (room - rect.height) / 2 : GAP;
      window.scrollTo({ top: Math.max(0, rect.top + window.scrollY - offset - lift), behavior: reduce ? 'auto' : 'smooth' });
    }
    measure();
    const timers = [150, 450, 900].map((delay) => window.setTimeout(measure, delay));
    next.current?.focus({ preventScroll: true });
    return () => timers.forEach((timer) => window.clearTimeout(timer));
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

  const placeCard = (): React.CSSProperties => {
    if (isNarrow()) return { left: GAP, right: GAP, bottom: GAP };
    const corner = { right: 2 * GAP, bottom: 2 * GAP, width: CARD_WIDTH };
    if (!box) return corner;
    const offset = stickyOffset();
    const fitTop = Math.min(Math.max(box.top, offset + GAP), window.innerHeight - cardHeight - GAP);
    const fitLeft = Math.min(Math.max(box.left, GAP), window.innerWidth - CARD_WIDTH - GAP);
    if (box.left + box.width + GAP + CARD_WIDTH <= window.innerWidth - GAP) return { left: box.left + box.width + GAP, top: fitTop, width: CARD_WIDTH };
    if (box.left - GAP - CARD_WIDTH >= GAP) return { left: box.left - GAP - CARD_WIDTH, top: fitTop, width: CARD_WIDTH };
    if (box.top + box.height + GAP + cardHeight <= window.innerHeight - GAP) return { left: fitLeft, top: box.top + box.height + GAP, width: CARD_WIDTH };
    if (box.top - GAP - cardHeight >= offset + GAP) return { left: fitLeft, top: box.top - GAP - cardHeight, width: CARD_WIDTH };
    return corner;
  };
  const cardStyle = placeCard();

  return (
    <div data-testid="tour" className="fixed inset-0 z-[60]" onKeyDown={onKeyDown}>
      <div className="absolute inset-0" aria-hidden="true" onClick={close} />
      {box ? (
        <div
          aria-hidden="true"
          data-testid="tour-highlight"
          className="pointer-events-none absolute rounded-[4px] ring-2 ring-background shadow-[0_0_0_9999px] shadow-foreground/55"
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
        className="absolute"
        style={cardStyle}
      >
        <CardHeader>
          <p className="text-sm text-muted-foreground" aria-live="polite">Step {index + 1} of {steps.length}</p>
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
