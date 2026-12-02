import { ArrowRightIcon, RepeatIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { loopValues, loopView, sortLoops } from './model';
import type { LoopRow } from './types';

export function LoopsSection({ loops, currentNumber }: { loops: LoopRow[]; currentNumber: string }) {
  const ordered = sortLoops(loops);
  return (
    <section id="loops" aria-labelledby="loops-title" className="scroll-mt-20">
      <h3 id="loops-title" className="font-heading text-2xl">Ownership loops to review</h3>
      <p className="mt-1 max-w-prose text-sm text-ink-soft">
        Companies that own each other round a loop through this one, on the register&apos;s stake bands. Many are legitimate group structures, such as employee trusts and nominee companies, or errors in the register. A loop is a lead to review, not a finding of wrongdoing.
      </p>
      {ordered.length ? (
        <ul data-testid="loops" className="loops mt-4 space-y-4">
          {ordered.map((row) => {
            const view = loopView(row);
            return (
              <li key={view.key} data-values={JSON.stringify(loopValues(row))} className="rounded-md border border-rule bg-sheet p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <RepeatIcon aria-hidden="true" className="size-4 text-ink-soft" />
                  <h4 className="font-heading text-lg">{view.size}-company loop</h4>
                  {view.mutualMajority ? <Badge variant="outline" className="tag-review border-review text-review">every link at 50% or more</Badge> : null}
                </div>
                <ol className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-2 text-sm">
                  {view.members.map((member, index) => (
                    <li key={member.number} className="flex items-center gap-2">
                      {member.number === currentNumber ? (
                        <span className="rounded-sm bg-teal-deep px-2 py-1 font-medium text-white">{member.label}</span>
                      ) : (
                        <Link to={`/screen/${member.number}`} className="rounded-sm border border-rule px-2 py-1 font-medium text-teal underline-offset-2 hover:underline">{member.label}</Link>
                      )}
                      <span className="num text-ink-soft">{view.links[index]}</span>
                      <ArrowRightIcon aria-hidden="true" className="size-4 text-ink-soft" />
                      {index === view.members.length - 1 ? <span className="font-medium">{view.members[0]?.label}</span> : null}
                    </li>
                  ))}
                </ol>
                <p className="mt-3 text-sm">
                  Circular stake <span className="num font-medium">{view.circular}</span>: the product of the stakes round the loop, lower bounds to upper bounds.
                  {view.mutualMajority ? ' Companies cannot each hold a majority of the other, so check the register entries.' : ''}
                </p>
              </li>
            );
          })}
        </ul>
      ) : <p className="mt-3 text-sm">None. No company that this one owns, directly or through one more company, owns it back.</p>}
    </section>
  );
}
