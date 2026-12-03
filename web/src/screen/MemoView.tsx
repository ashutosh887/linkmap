import { useState } from 'react';
import type { Memo } from '@/engine/types';
import { BadgeSection } from './BadgeSection';
import { OneAwaySection } from './OneAwaySection';
import { WhatIfSection } from './WhatIfSection';
import { ControlsSection, DeclaredParentsSection, DesignationSection, FlagsSection, NothingFoundSection } from './DetailSections';
import { CypherSection } from './CypherSection';
import { ConsoleSection } from './ConsoleSection';
import { LoopsSection } from '@/features/rings';
import { OwnersSection } from './OwnersSection';
import { RulingSection } from './RulingSection';
import { rulingsOf } from './rulingModel';
import { SummaryPanel } from './SummaryPanel';
import { SectionList, SectionStrip } from './SectionNav';

export function MemoView({ memo }: { memo: Memo }) {
  const first = memo.owners.find((owner) => owner.verdict === 'confirmed') ?? memo.owners[0];
  const [selectedId, setSelectedId] = useState<string | null>(first?.ownerId ?? null);
  const rulings = rulingsOf(memo);
  return (
    <div data-testid="memo" className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-10">
      <SectionStrip />
      <div className="space-y-6 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:self-start lg:overflow-y-auto">
        <SectionList />
        <SummaryPanel memo={memo} rulings={rulings} />
      </div>
      <div className="min-w-0 space-y-12 pb-16">
        <RulingSection memo={memo} rulings={rulings} />
        <OwnersSection memo={memo} selectedId={selectedId} onSelect={setSelectedId} />
        <DesignationSection memo={memo} />
        <ControlsSection memo={memo} />
        <DeclaredParentsSection memo={memo} />
        <FlagsSection memo={memo} />
        {memo.loops.length ? <LoopsSection loops={memo.loops} currentNumber={memo.number} /> : null}
        <NothingFoundSection memo={memo} />
        <OneAwaySection memo={memo} />
        <WhatIfSection memo={memo} />
        <CypherSection memo={memo} />
        <ConsoleSection number={memo.number} />
        <BadgeSection memo={memo} rulings={rulings} />
      </div>
    </div>
  );
}
