import { TriangleAlertIcon } from 'lucide-react';
import { INCOMPLETE_ABSENT_NOTE, incompleteBranchLine, incompleteCount, incompleteHeadline, incompleteRootLine } from '@/engine/incomplete';
import type { IncompleteView } from '@/engine/types';

export function IncompleteNotice({ incomplete }: { incomplete: IncompleteView }) {
  if (!incompleteCount(incomplete)) return <p data-testid="incomplete-absent" className="mb-4 text-sm text-ink-soft">{INCOMPLETE_ABSENT_NOTE}</p>;
  return (
    <div data-testid="incomplete" role="note" className="mb-4 rounded-md border border-review border-l-[6px] bg-review-tint p-4 text-sm">
      <p className="flex items-start gap-2 font-semibold text-review">
        <TriangleAlertIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span>{incompleteHeadline(incomplete)}.</span>
      </p>
      <ul className="mt-2 space-y-1 pl-6 text-ink">
        {incomplete.rootGap ? <li>{incompleteRootLine(incomplete)}</li> : null}
        {incomplete.branches.map((branch) => <li key={branch.ownerId}>{incompleteBranchLine(branch)}</li>)}
      </ul>
    </div>
  );
}
