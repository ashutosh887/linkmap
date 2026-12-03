import { TriangleAlertIcon } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { INCOMPLETE_ABSENT_NOTE, incompleteBranchLine, incompleteCount, incompleteHeadline, incompleteRootLine } from '@/engine/incomplete';
import type { IncompleteView } from '@/engine/types';

export function IncompleteNotice({ incomplete }: { incomplete: IncompleteView }) {
  if (!incompleteCount(incomplete)) return <p data-testid="incomplete-absent" className="text-sm text-muted-foreground">{INCOMPLETE_ABSENT_NOTE}</p>;
  return (
    <Alert data-testid="incomplete" role="note" className="border-caution/40 bg-caution-soft text-foreground *:[svg]:text-caution">
      <TriangleAlertIcon aria-hidden="true" />
      <AlertTitle className="text-caution">{incompleteHeadline(incomplete)}.</AlertTitle>
      <AlertDescription>
        <ul className="mt-1 list-disc space-y-1 pl-4 text-foreground">
          {incomplete.rootGap ? <li>{incompleteRootLine(incomplete)}</li> : null}
          {incomplete.branches.map((branch) => <li key={branch.ownerId}>{incompleteBranchLine(branch)}</li>)}
        </ul>
      </AlertDescription>
    </Alert>
  );
}
