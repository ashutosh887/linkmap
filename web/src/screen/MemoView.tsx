import { useState } from 'react';
import type { Memo } from '@/engine/types';
import { BadgeSection } from './BadgeSection';
import { OneAwaySection } from './OneAwaySection';
import { ControlsSection, DesignationSection, FlagsSection } from './DetailSections';
import { CypherSection } from './CypherSection';
import { ConsoleSection } from './ConsoleSection';
import { LoopsSection } from '@/features/rings';
import { OwnersSection } from './OwnersSection';
import { RulingSection } from './RulingSection';
import { rulingsOf } from './rulingModel';
import { SummaryPanel } from './SummaryPanel';

export function MemoView({ memo }: { memo: Memo }) {
  const first = memo.owners.find((owner) => owner.verdict === 'confirmed') ?? memo.owners[0];
  const [selectedId, setSelectedId] = useState<string | null>(first?.ownerId ?? null);
  const rulings = rulingsOf(memo);
  return (
    <div data-testid="memo" className="grid items-start gap-8 lg:grid-cols-[22rem_minmax(0,1fr)]">
      <SummaryPanel memo={memo} rulings={rulings} />
      <div className="min-w-0 space-y-12">
        <RulingSection memo={memo} rulings={rulings} />
        <OwnersSection memo={memo} selectedId={selectedId} onSelect={setSelectedId} />
        <OneAwaySection memo={memo} />
        <DesignationSection memo={memo} />
        <LoopsSection loops={memo.loops} currentNumber={memo.number} />
        <FlagsSection memo={memo} />
        <ControlsSection memo={memo} />
        <BadgeSection memo={memo} rulings={rulings} />
        <CypherSection memo={memo} />
        <ConsoleSection number={memo.number} />
      </div>
    </div>
  );
}
