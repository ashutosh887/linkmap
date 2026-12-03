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
import { SectionList, SectionSelect } from './SectionNav';

export function MemoView({ memo }: { memo: Memo }) {
  const first = memo.owners.find((owner) => owner.verdict === 'confirmed') ?? memo.owners[0];
  const [selectedId, setSelectedId] = useState<string | null>(first?.ownerId ?? null);
  const rulings = rulingsOf(memo);
  return (
    <div data-testid="memo" className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-10">
      <div>
        <SummaryPanel memo={memo} rulings={rulings} />
        <SectionList />
      </div>
      <div className="min-w-0 space-y-12 pb-16">
        <SectionSelect />
        <RulingSection memo={memo} rulings={rulings} />
        <OwnersSection memo={memo} selectedId={selectedId} onSelect={setSelectedId} />
        <DesignationSection memo={memo} />
        <ControlsSection memo={memo} />
        <FlagsSection memo={memo} />
        <LoopsSection loops={memo.loops} currentNumber={memo.number} />
        <OneAwaySection memo={memo} />
        <BadgeSection memo={memo} rulings={rulings} />
        <CypherSection memo={memo} />
        <ConsoleSection number={memo.number} />
      </div>
    </div>
  );
}
