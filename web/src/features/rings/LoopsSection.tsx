import { ArrowRightIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { MemoSection } from '@/screen/MemoSection';
import { loopValues, loopView, sortLoops } from './model';
import type { LoopRow } from './types';

export function LoopsSection({ loops, currentNumber }: { loops: LoopRow[]; currentNumber: string }) {
  const ordered = sortLoops(loops);
  return (
    <MemoSection
      id="loops"
      title="Ownership loops to review"
      lede={<>
        Companies that own each other round a loop through this one, on the register&apos;s stake bands. Many are legitimate group structures, such as employee trusts and nominee companies, or errors in the register. A loop is a lead to review, not a finding of wrongdoing.
      </>}
    >
      {ordered.length ? (
        <ul data-testid="loops" className="loops divide-y divide-border border-y border-border">
          {ordered.map((row) => {
            const view = loopView(row);
            return (
              <li key={view.key} data-values={JSON.stringify(loopValues(row))} className="py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="font-heading text-lg font-medium">{view.size}-company loop</h4>
                  {view.mutualMajority ? <span className="tag-review text-sm font-medium text-caution">every link at 50% or more</span> : null}
                </div>
                <ol className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-2 text-sm">
                  {view.members.map((member, index) => (
                    <li key={member.number} className="flex items-center gap-2">
                      {member.number === currentNumber ? (
                        <span className="border-b-2 border-primary py-1 font-semibold">{member.label}</span>
                      ) : (
                        <Link to={`/screen/${encodeURIComponent(member.number)}`} className="link inline-flex min-h-11 items-center font-medium">{member.label}</Link>
                      )}
                      <span className="num text-muted-foreground">{view.links[index]}</span>
                      <ArrowRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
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
      ) : <p className="text-sm">None. No company that this one owns, directly or through one more company, owns it back.</p>}
    </MemoSection>
  );
}
