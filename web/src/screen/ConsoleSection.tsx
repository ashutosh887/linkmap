import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ChevronDownIcon, TerminalIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { readPermalink } from './consolePermalink';

const CypherConsole = lazy(() => import('./CypherConsole'));

export function ConsoleSection({ number }: { number: string }) {
  const [open, setOpen] = useState(() => readPermalink().kind !== 'none');
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    if (readPermalink().kind !== 'none') section.current?.scrollIntoView({ block: 'start' });
  }, []);
  return (
    <section ref={section} id="run-cypher" aria-labelledby="run-cypher-title" className="scroll-mt-20" data-console-open={open}>
      <h3 id="run-cypher-title" className="font-heading text-2xl">Run the Cypher</h3>
      <p className="mt-1 text-sm text-ink-soft">Pick a query from the repo, edit it and run it against the graph loaded in this tab for {number}. Nothing leaves the browser. Copy a link to share the query, or copy the command that runs it on linkmap.rl.</p>
      <Button
        type="button"
        variant="outline"
        data-testid="console-toggle"
        aria-expanded={open}
        aria-controls="run-cypher-body"
        className="mt-3 h-10 gap-2"
        onClick={() => setOpen((value) => !value)}
      >
        <TerminalIcon />
        {open ? 'Hide the console' : 'Open the console'}
        <ChevronDownIcon className={open ? 'rotate-180 transition-transform' : 'transition-transform'} />
      </Button>
      <div id="run-cypher-body" className="mt-3" hidden={!open}>
        {open ? (
          <Suspense fallback={<p className="text-sm text-ink-soft">Loading the console.</p>}>
            <CypherConsole number={number} />
          </Suspense>
        ) : null}
      </div>
    </section>
  );
}
