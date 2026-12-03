import { Callout } from '@/components/Callout';
import { INCOMPLETE_ABSENT_NOTE, incompleteBranchLine, incompleteCount, incompleteHeadline, incompleteRootLine } from '@/engine/incomplete';
import type { IncompleteView } from '@/engine/types';

export function IncompleteNotice({ incomplete }: { incomplete: IncompleteView }) {
  if (!incompleteCount(incomplete)) return <p data-testid="incomplete-absent" className="text-sm text-muted-foreground">{INCOMPLETE_ABSENT_NOTE}</p>;
  return (
    <Callout data-testid="incomplete" tone="caution" title={`${incompleteHeadline(incomplete)}.`}>
        <ul className="list-disc space-y-1 pl-4 text-foreground">
          {incomplete.rootGap ? <li>{incompleteRootLine(incomplete)}</li> : null}
          {incomplete.branches.map((branch) => <li key={branch.ownerId}>{incompleteBranchLine(branch)}</li>)}
        </ul>
    </Callout>
  );
}
