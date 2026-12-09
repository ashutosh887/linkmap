import { GaugeIcon, ListTreeIcon } from 'lucide-react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';
import { CodeBlock } from '@/components/CodeBlock';
import { SOURCES, STATEMENTS, type StatementName } from '@/engine/memo';
import type { Memo } from '@/engine/types';
import { formatCount } from '@/lib/format';
import type { ConsoleAsk } from './consoleRequest';
import { MemoSection } from './MemoSection';

export function CypherSection({ memo, onAsk }: { memo: Memo; onAsk: (ask: ConsoleAsk) => void }) {
  const { pulled } = memo;
  const names = Object.keys(STATEMENTS) as StatementName[];
  return (
    <MemoSection id="cypher" title="The queries behind this memo" lede="Every figure above comes from one of these Cypher statements. Each line names the repository file the statement comes from, and each takes the company number as $number.">
      {pulled ? (
        <p data-testid="pulled" className="pulled mb-4 text-sm text-muted-foreground">
          Loaded {formatCount(pulled.nodes)} node{pulled.nodes === 1 ? '' : 's'} for this memo from a {(pulled.shardWireBytes / 1024).toFixed(0)} KB slice of the register{pulled.shardCached ? ' already in this tab' : ''}, in {pulled.totalMs.toFixed(0)} ms.
        </p>
      ) : null}
      <div data-testid="cypher-plans" className="mb-4 flex flex-col gap-3 rounded-lg border bg-muted/40 p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-prose text-sm">
          <span className="font-medium">Relate&apos;s own plan.</span>{' '}
          <span className="text-muted-foreground">Profile runs each statement in Relate in this tab and shows the rows, time and database hits for each operator, with any notices Relate raises. To explain or profile one statement, use the buttons on its line below.</span>
        </p>
        <Button type="button" variant="outline" data-testid="cypher-profile-all" className="h-11 shrink-0 gap-1.5" onClick={() => onAsk({ kind: 'profile-all' })}>
          <GaugeIcon />
          Profile every memo statement
        </Button>
      </div>
      <Accordion multiple className="rounded-lg border px-4">
        {names.map((name) => (
          <AccordionItem key={name} value={name}>
            <AccordionTrigger className="min-h-11 font-mono text-sm">
              <span className="flex min-w-0 flex-col gap-0.5 sm:flex-row sm:gap-3">
                <span className="break-all">{name}</span>
                <span className="font-sans font-normal break-words text-muted-foreground">{SOURCES[name]}, {(memo.timings[name] ?? 0).toFixed(1)} ms</span>
              </span>
            </AccordionTrigger>
            <AccordionContent keepMounted>
              <div className="mb-3 flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" data-testid="cypher-explain" data-statement={name} className="h-10 gap-1.5" onClick={() => onAsk({ kind: 'statement', id: name, mode: 'explain' })} aria-label={`Explain ${name} in the console`}>
                  <ListTreeIcon />
                  Explain
                </Button>
                <Button type="button" variant="outline" size="sm" data-testid="cypher-profile" data-statement={name} className="h-10 gap-1.5" onClick={() => onAsk({ kind: 'statement', id: name, mode: 'profile' })} aria-label={`Profile ${name} in the console`}>
                  <GaugeIcon />
                  Profile
                </Button>
              </div>
              <div className="[&_pre]:max-h-96 [&_pre]:overflow-auto"><CodeBlock code={STATEMENTS[name]} label={name} /></div>
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </MemoSection>
  );
}
