import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { XIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { TOUR_STEPS, rememberTourDismissed, type TourStep } from './steps';

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

const PAD = 6;
const GAP = 12;
const EDGE = 2;
const CARD_WIDTH = 340;
const MIN_SHOWN = 24;
const MIN_STACKED = 200;
const SETTLE_LIMIT = 2000;
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']);

const presentSteps = () => TOUR_STEPS.filter((step) => document.querySelector(step.target));
const orderOf = (step: TourStep) => TOUR_STEPS.indexOf(step);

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

type Mode = 'sheet' | 'beside' | 'stack' | 'dock';

const roomBeside = (rect: DOMRect) => rect.right + GAP + CARD_WIDTH <= window.innerWidth - GAP || rect.left - GAP - CARD_WIDTH >= GAP;

const modeFor = (rect: DOMRect, cardHeight: number): Mode => {
  if (window.innerWidth < 640) return 'sheet';
  if (roomBeside(rect)) return 'beside';
  if (window.innerHeight - stickyOffset() - cardHeight - 3 * GAP >= MIN_STACKED) return 'stack';
  return 'dock';
};

const reserveFor = (mode: Mode, cardHeight: number) => ({
  bottom: mode === 'sheet' || mode === 'stack' ? cardHeight + 2 * GAP : EDGE,
  right: mode === 'dock' ? CARD_WIDTH + 2 * GAP : EDGE,
});

const inside = (box: Box | null, x: number, y: number) => !!box && x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height;

export default function Tour({ onClose }: { onClose: () => void }) {
  const [steps, setSteps] = useState(presentSteps);
  const [step, setStep] = useState<TourStep | undefined>(() => steps[0]);
  const [box, setBox] = useState<Box | null>(null);
  const [cardHeight, setCardHeight] = useState(240);
  const [mode, setMode] = useState<Mode>('stack');
  const [shown, setShown] = useState(false);
  const [travel, setTravel] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const opener = useRef<Element | null>(document.activeElement);

  const close = useCallback(() => {
    rememberTourDismissed();
    onClose();
    if (opener.current instanceof HTMLElement) opener.current.focus({ preventScroll: true });
  }, [onClose]);

  const go = useCallback((direction: 1 | -1) => {
    if (!step) return close();
    const live = presentSteps();
    const at = orderOf(step);
    const ahead = direction > 0 ? live.filter((item) => orderOf(item) > at) : live.filter((item) => orderOf(item) < at).reverse();
    setSteps(live.includes(step) ? live : [...live, step].sort((a, b) => orderOf(a) - orderOf(b)));
    if (ahead[0]) setStep(ahead[0]);
    else if (direction > 0) close();
  }, [step, close]);

  const measure = useCallback(() => {
    const element = step ? document.querySelector(step.target) : null;
    if (!element) return setBox(null);
    const rect = element.getBoundingClientRect();
    const height = card.current?.offsetHeight ?? 240;
    const nextMode = modeFor(rect, height);
    const reserve = reserveFor(nextMode, height);
    const top = Math.max(rect.top - PAD, stickyOffset() + EDGE);
    const bottom = Math.min(rect.bottom + PAD, window.innerHeight - reserve.bottom);
    const left = Math.max(rect.left - PAD, EDGE);
    const right = Math.min(rect.right + PAD, window.innerWidth - reserve.right);
    setCardHeight(height);
    if (bottom - top < MIN_SHOWN || right <= left) return;
    setMode(nextMode);
    setBox({ top, left, width: right - left, height: bottom - top });
  }, [step]);

  useLayoutEffect(() => {
    setShown(false);
    setBox(null);
    const element = step ? document.querySelector(step.target) : null;
    let frame = 0;
    const reveal = () => {
      measure();
      frame = window.requestAnimationFrame(() => {
        measure();
        frame = window.requestAnimationFrame(() => setShown(true));
      });
    };
    next.current?.focus({ preventScroll: true });
    if (!element) {
      reveal();
      return () => window.cancelAnimationFrame(frame);
    }
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const rect = element.getBoundingClientRect();
    const offset = stickyOffset();
    const height = card.current?.offsetHeight ?? 240;
    const reserve = reserveFor(modeFor(rect, height), height).bottom;
    const room = window.innerHeight - offset - reserve - 2 * PAD;
    const lift = rect.height < room ? (room - rect.height) / 2 + PAD : GAP + PAD;
    const limit = document.documentElement.scrollHeight - window.innerHeight;
    const goal = Math.min(Math.max(0, rect.top + window.scrollY - offset - lift), Math.max(0, limit));
    window.scrollTo({ top: goal, behavior: reduce ? 'auto' : 'smooth' });
    const started = performance.now();
    let last = window.scrollY;
    let still = 0;
    const watch = () => {
      const y = window.scrollY;
      still = Math.abs(y - last) < 0.5 ? still + 1 : 0;
      last = y;
      const elapsed = performance.now() - started;
      if (Math.abs(y - goal) <= 1 || (still >= 6 && elapsed > 300) || elapsed > SETTLE_LIMIT) return reveal();
      frame = window.requestAnimationFrame(watch);
    };
    frame = window.requestAnimationFrame(watch);
    return () => window.cancelAnimationFrame(frame);
  }, [step, travel, measure]);

  useEffect(() => {
    let width = window.innerWidth;
    let timer = 0;
    const onResize = () => {
      window.clearTimeout(timer);
      if (window.innerWidth === width) {
        measure();
        return;
      }
      flushSync(() => setShown(false));
      timer = window.setTimeout(() => {
        width = window.innerWidth;
        setTravel((count) => count + 1);
      }, 150);
    };
    window.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', onResize);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('scroll', measure);
      window.removeEventListener('resize', onResize);
    };
  }, [measure]);

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const hold = (event: Event) => {
      const panel = card.current;
      if (panel && event.target instanceof Node && panel.contains(event.target) && panel.scrollHeight > panel.clientHeight) return;
      event.preventDefault();
    };
    element.addEventListener('wheel', hold, { passive: false });
    element.addEventListener('touchmove', hold, { passive: false });
    return () => {
      element.removeEventListener('wheel', hold);
      element.removeEventListener('touchmove', hold);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const panel = card.current;
      if (!panel) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        go(1);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        go(-1);
      } else if (SCROLL_KEYS.has(event.key) || (event.key === ' ' && !(document.activeElement instanceof HTMLButtonElement))) {
        event.preventDefault();
      } else if (event.key === 'Tab') {
        const focusable = [...panel.querySelectorAll<HTMLElement>('button:not([disabled])')];
        const first = focusable.at(0);
        const end = focusable.at(-1);
        if (!first || !end) return;
        const active = document.activeElement;
        if (!(active instanceof HTMLElement) || !panel.contains(active)) {
          event.preventDefault();
          (event.shiftKey ? end : first).focus();
        } else if (event.shiftKey && active === first) {
          event.preventDefault();
          end.focus();
        } else if (!event.shiftKey && active === end) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [close, go]);

  useEffect(() => {
    if (!step) close();
  }, [step, close]);

  if (!step) return null;
  const position = steps.indexOf(step);
  const last = !steps.some((item) => orderOf(item) > orderOf(step));
  const first = !steps.some((item) => orderOf(item) < orderOf(step));

  const placeCard = (): React.CSSProperties => {
    const offset = stickyOffset();
    const maxHeight = window.innerHeight - offset - 2 * GAP;
    if (mode === 'sheet') return { left: GAP, right: GAP, bottom: GAP, maxHeight };
    if (mode === 'dock') return { right: GAP, top: offset + GAP, width: CARD_WIDTH, maxHeight };
    const corner = { right: 2 * GAP, bottom: 2 * GAP, width: CARD_WIDTH, maxHeight };
    if (!box) return corner;
    const fitTop = Math.max(offset + GAP, Math.min(box.top, window.innerHeight - cardHeight - GAP));
    const fitLeft = Math.min(Math.max(box.left, GAP), window.innerWidth - CARD_WIDTH - GAP);
    if (box.left + box.width + GAP + CARD_WIDTH <= window.innerWidth - GAP) return { left: box.left + box.width + GAP, top: fitTop, width: CARD_WIDTH, maxHeight };
    if (box.left - GAP - CARD_WIDTH >= GAP) return { left: box.left - GAP - CARD_WIDTH, top: fitTop, width: CARD_WIDTH, maxHeight };
    if (box.top + box.height + GAP + cardHeight <= window.innerHeight - GAP) return { left: fitLeft, top: box.top + box.height + GAP, width: CARD_WIDTH, maxHeight };
    if (box.top - GAP - cardHeight >= offset + GAP) return { left: fitLeft, top: box.top - GAP - cardHeight, width: CARD_WIDTH, maxHeight };
    return corner;
  };

  const onBackdrop = (event: React.MouseEvent) => {
    if (shown && inside(box, event.clientX, event.clientY)) return;
    close();
  };

  return (
    <div ref={root} data-testid="tour" className="fixed inset-0 z-[60] overscroll-contain">
      <div className="absolute inset-0" aria-hidden="true" onClick={onBackdrop} />
      {shown && box ? (
        <div
          aria-hidden="true"
          data-testid="tour-highlight"
          className="pointer-events-none absolute rounded-md ring-2 ring-background shadow-[0_0_0_9999px] shadow-foreground/55"
          style={box}
        />
      ) : (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-foreground/55" />
      )}
      <Card
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        data-state={shown ? 'placed' : 'moving'}
        className={cn('absolute overflow-y-auto overscroll-contain shadow-lg', shown ? 'opacity-100 transition-opacity duration-150 motion-reduce:transition-none' : 'pointer-events-none opacity-0')}
        style={placeCard()}
      >
        <CardHeader className="pr-14">
          <p className="text-sm text-muted-foreground" aria-live="polite">Step {position + 1} of {steps.length}</p>
          <CardTitle><h2 id="tour-title" className="text-xl text-pretty">{step.title}</h2></CardTitle>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Close the tour" onClick={close} className="absolute top-1.5 right-1.5">
            <XIcon />
          </Button>
        </CardHeader>
        <CardContent>
          <p id="tour-body" className="text-sm leading-relaxed text-pretty text-muted-foreground">{step.body}</p>
        </CardContent>
        <CardFooter className="justify-between gap-2">
          <Button type="button" variant="ghost" className="-ml-2" onClick={close}>Skip</Button>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => go(-1)} disabled={first}>Back</Button>
            <Button ref={next} type="button" data-testid="tour-next" onClick={() => go(1)}>{last ? 'Done' : 'Next'}</Button>
          </div>
        </CardFooter>
      </Card>
    </div>
  );
}
