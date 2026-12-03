import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ChevronDownIcon, TerminalIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MemoSection } from './MemoSection';
import { readPermalink } from './consolePermalink';

const CypherConsole = lazy(() => import('./CypherConsole'));

export function ConsoleSection({ number }: { number: string }) {
  const [open, setOpen] = useState(() => readPermalink().kind !== 'none');
  const section = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (readPermalink().kind !== 'none') section.current?.scrollIntoView({ block: 'start' });
  }, []);
  return (
    <div ref={section} data-console-open={open}>
    <MemoSection
      id="run-cypher"
      title="Run the Cypher"
      lede={<>Pick a query from the repo, edit it and run it against the graph loaded in this tab for {number}. Nothing leaves the browser. Copy a link to share the query, or copy the command that runs it on linkmap.rl.</>}
    >
      <Button
        type="button"
        variant="outline"
        data-testid="console-toggle"
        aria-expanded={open}
        aria-controls="run-cypher-body"
        className="h-11 gap-2"
        onClick={() => setOpen((value) => !value)}
      >
        <TerminalIcon />
        {open ? 'Hide the console' : 'Open the console'}
        <ChevronDownIcon className={open ? 'rotate-180 transition-transform' : 'transition-transform'} />
      </Button>
      <div id="run-cypher-body" className="mt-3" hidden={!open}>
        {open ? (
          <Suspense fallback={<p className="text-sm text-muted-foreground">Loading the console.</p>}>
            <CypherConsole number={number} />
          </Suspense>
        ) : null}
      </div>
    </MemoSection>
    </div>
  );
}
