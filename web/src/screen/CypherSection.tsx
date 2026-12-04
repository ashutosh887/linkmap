import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { CodeBlock } from '@/components/CodeBlock';
import { SOURCES, STATEMENTS, type StatementName } from '@/engine/memo';
import type { Memo } from '@/engine/types';
import { formatCount } from '@/lib/format';
import { MemoSection } from './MemoSection';

export function CypherSection({ memo }: { memo: Memo }) {
  const { pulled } = memo;
  const names = Object.keys(STATEMENTS) as StatementName[];
  return (
    <MemoSection id="cypher" title="The queries behind this memo" lede="Every figure above comes from one of these Cypher statements, read from the repository file named on each line. Parameter: $number.">
      {pulled ? (
        <p data-testid="pulled" className="pulled mb-4 text-sm text-muted-foreground">
          Pulled {formatCount(pulled.nodes)} node{pulled.nodes === 1 ? '' : 's'} for this memo ({(pulled.shardWireBytes / 1024).toFixed(0)} KB shard{pulled.shardCached ? ', already in this tab' : ''}, {pulled.totalMs.toFixed(0)} ms).
        </p>
      ) : null}
      <Accordion multiple className="rounded-lg border px-4">
        {names.map((name) => (
          <AccordionItem key={name} value={name}>
            <AccordionTrigger className="font-mono text-sm">
              <span className="flex min-w-0 flex-col gap-0.5 sm:flex-row sm:gap-3">
                <span className="break-all">{name}</span>
                <span className="font-sans font-normal break-words text-muted-foreground">{SOURCES[name]}, {(memo.timings[name] ?? 0).toFixed(1)} ms</span>
              </span>
            </AccordionTrigger>
            <AccordionContent keepMounted>
              <div className="[&_pre]:max-h-96 [&_pre]:overflow-auto"><CodeBlock code={STATEMENTS[name]} label={name} /></div>
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </MemoSection>
  );
}
