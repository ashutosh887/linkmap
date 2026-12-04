import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { CONTAINER } from '@/components/Section';
import { Stamp } from '@/components/Pill';
import { buttonVariants } from '@/components/ui/button';
import { examples } from '@/content';
import { NOT_FOUND_TITLE } from '@/lib/routes';
import { cn } from '@/lib/utils';

export default function NotFound() {
  useEffect(() => {
    const previous = document.title;
    document.title = NOT_FOUND_TITLE;
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex';
    document.head.append(robots);
    return () => {
      robots.remove();
      document.title = previous;
    };
  }, []);

  return (
    <div className={cn(CONTAINER, 'grid items-start gap-12 pt-12 pb-16 sm:pt-20 sm:pb-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:gap-16')}>
      <div>
        <Stamp tone="neutral" size="lg">Error 404</Stamp>
        <h1 className="mt-6 max-w-xl text-4xl font-semibold tracking-tight sm:text-5xl">This page is not in the register</h1>
        <p className="mt-5 max-w-prose text-lg text-muted-foreground">No page exists at this address. A company memo lives at /screen/ followed by the company number, such as 01126618.</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link to="/screen" className={buttonVariants()}>Screen a company</Link>
          <Link to="/" className={buttonVariants({ variant: 'outline' })}>Back to the start</Link>
        </div>
      </div>
      <section aria-labelledby="real-memos" className="rounded-xl border bg-card">
        <h2 id="real-memos" className="border-b px-5 py-4 text-base font-semibold">Or open a real memo</h2>
        <ul className="divide-y">
          {examples.map((example) => (
            <li key={example.number}>
              <Link to={`/screen/${example.number}`} className="group flex min-h-11 flex-col gap-0.5 px-5 py-3 transition-colors hover:bg-muted/40">
                <span className="font-medium group-hover:underline group-hover:underline-offset-4">{example.name}</span>
                <span className="text-sm text-muted-foreground"><span className="num">{example.number}</span>, {example.chip.toLowerCase()}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
