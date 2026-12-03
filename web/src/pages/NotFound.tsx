import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
    <div className="mx-auto grid min-h-[60vh] max-w-6xl items-start gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
      <div>
        <p className="num inline-block rounded-[3px] border-2 border-danger px-3 py-1 text-2xl font-bold text-danger">Not found</p>
        <p className="sr-only">Error 404</p>
        <h1 className="mt-5 max-w-xl text-[2rem] leading-[1.05] tracking-[-0.025em] sm:text-[2.75rem]">This page is not in the register</h1>
        <p className="mt-3 max-w-prose leading-relaxed text-muted-foreground">No page exists at this address. Company memos live at /screen/ followed by the company number, such as 01126618.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to="/screen" className={cn(buttonVariants({ size: 'lg' }), 'h-11 px-5')}>Screen a company</Link>
          <Link to="/" className={cn(buttonVariants({ size: 'lg', variant: 'outline' }), 'h-11 px-5')}>Back to the start</Link>
        </div>
      </div>
      <Card variant="ruled">
        <CardHeader>
          <CardTitle className="text-lg font-bold">Or open a real memo</CardTitle>
        </CardHeader>
        <CardContent>
          <ul>
            {examples.map((example) => (
              <li key={example.number}>
                <Link to={`/screen/${example.number}`} className="group flex min-h-11 flex-col gap-0.5 border-b border-border py-2.5">
                  <span className="font-semibold text-foreground group-hover:underline group-hover:underline-offset-4">{example.name}</span>
                  <span className="text-sm text-muted-foreground"><span className="num">{example.number}</span> {example.chip}</span>
                </Link>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
