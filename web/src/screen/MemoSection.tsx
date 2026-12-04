import type { ReactNode } from 'react';
import { Card, CardAction, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { CONTAINER } from '@/components/Section';
import { cn } from '@/lib/utils';

interface Props {
  id: string;
  title: string;
  lede?: ReactNode;
  action?: ReactNode;
  testId?: string;
  children: ReactNode;
}

export function MemoSection({ id, title, lede, action, testId, children }: Props) {
  return (
    <section id={id} data-testid={testId} aria-labelledby={`${id}-title`} className={cn(CONTAINER, 'scroll-mt-20 py-3')}>
      <Card className="gap-6 py-6 [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]">
        <CardHeader>
          <h2 id={`${id}-title`} className="text-xl font-semibold tracking-tight">{title}</h2>
          {lede ? <CardDescription className="max-w-[72ch] text-sm leading-relaxed">{lede}</CardDescription> : null}
          {action ? <CardAction>{action}</CardAction> : null}
        </CardHeader>
        <CardContent className="min-w-0">{children}</CardContent>
      </Card>
    </section>
  );
}
