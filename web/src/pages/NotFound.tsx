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
    <div className="survey-grid">
      <div className="mx-auto max-w-3xl px-4 py-20 sm:px-6">
        <p className="inline-block -rotate-1 border-2 border-stamp px-3 py-1 font-heading text-lg font-semibold text-stamp">404 No such page</p>
        <h1 className="mt-5 font-heading text-4xl leading-[1.08] font-semibold sm:text-5xl">This address is not in the register</h1>
        <p className="mt-3 max-w-prose text-lg leading-relaxed text-ink-soft">No page exists here. Company memos live at /screen/ followed by the 8-character company number, such as 01126618.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to="/" className={cn(buttonVariants({ size: 'lg' }), 'h-11 px-5')}>Back to the start</Link>
          <Link to="/screen" className={cn(buttonVariants({ size: 'lg', variant: 'outline' }), 'h-11 px-5')}>Screen a company</Link>
        </div>
        <h2 className="mt-10 font-heading text-xl font-semibold">Open a real memo</h2>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {content.examples.map((example) => (
            <li key={example.number}>
              <Link to={`/screen/${example.number}`} className="text-teal underline underline-offset-2">{example.name}</Link>
              <span className="text-ink-soft"> ({example.number}), {example.chip.toLowerCase()}</span>
            </li>
          ))}
        </ul>
        <p className="mt-6 text-ink-soft"><Link to="/how-it-works" className="text-teal underline underline-offset-2">How it works</Link> and <Link to="/results" className="text-teal underline underline-offset-2">measured results</Link>.</p>
      </div>
    </div>
  );
}
