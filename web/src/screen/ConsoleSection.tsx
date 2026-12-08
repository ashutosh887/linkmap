import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ChevronDownIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MemoSection } from './MemoSection';
import { readPermalink } from './consolePermalink';
import type { ConsoleRequest } from './consoleRequest';

const CypherConsole = lazy(() => import('./CypherConsole'));

export function ConsoleSection({ number, request }: { number: string; request: ConsoleRequest | null }) {
  const [open, setOpen] = useState(() => readPermalink().kind !== 'none');
  const section = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (readPermalink().kind !== 'none') section.current?.scrollIntoView({ block: 'start' });
  }, []);
  useEffect(() => {
    if (request) setOpen(true);
  }, [request]);
  return (
    <div ref={section} data-console-open={open}>
    <MemoSection
      id="run-cypher"
      title="Run the Cypher"
      lede={<>Edit any query from the repository and run it on the graph loaded in this tab for {number}. Nothing leaves the browser.</>}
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
        {open ? 'Hide the console' : 'Open the console'}
        <ChevronDownIcon className={open ? 'rotate-180 transition-transform' : 'transition-transform'} />
      </Button>
      <div id="run-cypher-body" className="mt-3" hidden={!open}>
        {open ? (
          <Suspense fallback={<p className="text-sm text-muted-foreground">Loading the console.</p>}>
            <CypherConsole number={number} request={request} />
          </Suspense>
        ) : null}
      </div>
    </MemoSection>
    </div>
  );
}
