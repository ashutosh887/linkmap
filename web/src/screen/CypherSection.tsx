import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { CodeBlock } from '@/components/CodeBlock';
import { SOURCES, STATEMENTS, type StatementName } from '@/engine/memo';
import type { Memo } from '@/engine/types';
import { formatCount } from '@/lib/format';
import { MemoSection } from './MemoSection';

export function CypherSection({ memo }: { memo: Memo }) {
  const { pulled } = memo;
  return (
    <MemoSection id="cypher" title="Cypher">
      {pulled ? (
        <p data-testid="pulled" className="pulled mb-4 text-sm text-muted-foreground">
          Pulled {formatCount(pulled.nodes)} node{pulled.nodes === 1 ? '' : 's'} for this memo ({(pulled.shardWireBytes / 1024).toFixed(0)} KB shard{pulled.shardCached ? ', already in this tab' : ''}, {pulled.totalMs.toFixed(0)} ms).
        </p>
      ) : null}
      <Accordion className="rounded-xl bg-card px-4 ring-1 ring-foreground/10">
        <AccordionItem value="all">
          <AccordionTrigger className="py-4 font-sans text-base font-medium">Cypher behind every figure</AccordionTrigger>
          <AccordionContent>
            <p className="text-sm text-muted-foreground">The text below is read from the repository files named on each line. Parameter: $number.</p>
            <Accordion multiple className="mt-3">
              {(Object.keys(STATEMENTS) as StatementName[]).map((name) => (
                <AccordionItem key={name} value={name}>
                  <AccordionTrigger className="font-mono text-[0.82rem]">
                    {name}
                    <span className="ml-3 font-sans font-normal text-muted-foreground">{SOURCES[name]}, {(memo.timings[name] ?? 0).toFixed(1)} ms</span>
                  </AccordionTrigger>
                  <AccordionContent>
                    <div className="[&_pre]:max-h-96 [&_pre]:overflow-auto"><CodeBlock code={STATEMENTS[name]} label={name} /></div>
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </MemoSection>
  );
}
