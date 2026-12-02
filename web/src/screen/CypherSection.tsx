import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { SOURCES, STATEMENTS, type StatementName } from '@/engine/memo';
import type { Memo } from '@/engine/types';
import { formatCount } from '@/lib/format';

export function CypherSection({ memo }: { memo: Memo }) {
  const { pulled } = memo;
  return (
    <section id="cypher" aria-labelledby="cypher-title" className="scroll-mt-20">
      <h3 id="cypher-title" className="font-heading text-2xl">Cypher</h3>
      {pulled ? (
        <p data-testid="pulled" className="pulled mt-1 text-sm text-ink-soft">
          Pulled {formatCount(pulled.nodes)} node{pulled.nodes === 1 ? '' : 's'} for this memo ({(pulled.shardWireBytes / 1024).toFixed(0)} KB shard{pulled.shardCached ? ', already in this tab' : ''}, {pulled.totalMs.toFixed(0)} ms).
        </p>
      ) : null}
      <Accordion className="mt-3 rounded-md border border-rule bg-sheet px-4">
        <AccordionItem value="all">
          <AccordionTrigger className="py-3 text-base font-semibold">Cypher behind every figure</AccordionTrigger>
          <AccordionContent>
            <p className="text-sm text-ink-soft">The text below is read from the repository files named on each line. Parameter: $number.</p>
            <Accordion multiple className="mt-3">
              {(Object.keys(STATEMENTS) as StatementName[]).map((name) => (
                <AccordionItem key={name} value={name}>
                  <AccordionTrigger className="font-mono text-[0.82rem]">
                    {name}
                    <span className="ml-3 font-sans font-normal text-ink-soft">{SOURCES[name]}, {(memo.timings[name] ?? 0).toFixed(1)} ms</span>
                  </AccordionTrigger>
                  <AccordionContent>
                    <pre className="max-h-96 overflow-auto rounded-sm bg-teal-deep p-3 font-mono text-xs leading-relaxed text-[#d7e5e1]"><code>{STATEMENTS[name]}</code></pre>
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </section>
  );
}
