import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { buttonVariants } from '@/components/ui/button';
import { content } from '@/content';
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
    <div className="survey-grid min-h-[60vh]">
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
        <p className="num font-mono text-sm text-ink-soft">Error 404</p>
        <h1 className="mt-2 max-w-3xl font-heading text-3xl leading-[1.1] font-semibold sm:text-4xl">This page is not in the register</h1>
        <p className="mt-3 max-w-prose leading-relaxed text-ink-soft">No page exists at this address. Company memos live at /screen/ followed by the company number, such as 01126618.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to="/screen" className={cn(buttonVariants({ size: 'lg' }), 'h-11 px-5')}>Screen a company</Link>
          <Link to="/" className={cn(buttonVariants({ size: 'lg', variant: 'outline' }), 'h-11 px-5')}>Back to the start</Link>
        </div>
        <h2 className="mt-12 font-heading text-xl font-semibold">Or open a real memo</h2>
        <ul className="mt-3 max-w-3xl divide-y divide-rule border-y border-ink bg-paper/80">
          {content.examples.map((example) => (
            <li key={example.number}>
              <Link to={`/screen/${example.number}`} className="grid min-h-11 items-center gap-x-4 py-2 hover:bg-muted sm:grid-cols-[minmax(0,1fr)_6rem_minmax(0,14rem)]">
                <span className="font-medium text-teal underline underline-offset-2">{example.name}</span>
                <span className="num font-mono text-sm text-ink-soft">{example.number}</span>
                <span className="text-sm text-ink-soft">{example.chip}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
