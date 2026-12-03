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
    <MemoSection id="cypher" title="Cypher">
      {pulled ? (
        <p data-testid="pulled" className="pulled mb-4 text-sm text-muted-foreground">
          Pulled {formatCount(pulled.nodes)} node{pulled.nodes === 1 ? '' : 's'} for this memo ({(pulled.shardWireBytes / 1024).toFixed(0)} KB shard{pulled.shardCached ? ', already in this tab' : ''}, {pulled.totalMs.toFixed(0)} ms).
        </p>
      ) : null}
      <p className="mb-3 max-w-prose text-sm text-muted-foreground">Every figure comes from one of these statements, read from the repository file named on each line. Parameter: $number.</p>
      <Accordion multiple defaultValue={[names[0] as string]} className="rounded-xl bg-card px-4 ring-1 ring-foreground/10">
        {names.map((name) => (
          <AccordionItem key={name} value={name}>
            <AccordionTrigger className="font-mono text-[0.82rem]">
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
