import { useState } from 'react';
import type { Memo } from '@/engine/types';
import { BadgeSection } from './BadgeSection';
import { OneAwaySection } from './OneAwaySection';
import { WhatIfSection } from './WhatIfSection';
import { SetAsideSection } from './SetAsideSection';
import { AsOfSection } from './AsOfSection';
import { ControlsSection, DeclaredParentsSection, DesignationSection, FlagsSection, NothingFoundSection } from './DetailSections';
import { CypherSection } from './CypherSection';
import { ConsoleSection } from './ConsoleSection';
import { LoopsSection } from '@/features/rings';
import { OwnersSection } from './OwnersSection';
import { RulingSection } from './RulingSection';
import { rulingsOf } from './rulingModel';
import { SummaryPanel } from './SummaryPanel';
import type { ConsoleAsk, ConsoleRequest } from './consoleRequest';

export function MemoView({ memo }: { memo: Memo }) {
  const first = memo.owners.find((owner) => owner.verdict === 'confirmed') ?? memo.owners[0];
  const [selectedId, setSelectedId] = useState<string | null>(first?.ownerId ?? null);
  const rulings = rulingsOf(memo);
  const [consoleRequest, setConsoleRequest] = useState<ConsoleRequest | null>(null);
  const askConsole = (ask: ConsoleAsk) => setConsoleRequest((previous) => ({ ...ask, key: (previous?.key ?? 0) + 1 }));
  return (
    <div data-testid="memo">
      <SummaryPanel memo={memo} rulings={rulings} />
      <RulingSection memo={memo} rulings={rulings} />
      <OwnersSection memo={memo} selectedId={selectedId} onSelect={setSelectedId} />
      <DesignationSection memo={memo} />
      <AsOfSection memo={memo} />
      <ControlsSection memo={memo} />
      <DeclaredParentsSection memo={memo} />
      <FlagsSection memo={memo} />
      {memo.loops.length ? <LoopsSection loops={memo.loops} currentNumber={memo.number} /> : null}
      <NothingFoundSection memo={memo} />
      <OneAwaySection memo={memo} />
      <SetAsideSection memo={memo} />
      <WhatIfSection memo={memo} />
      <CypherSection memo={memo} onAsk={askConsole} />
      <ConsoleSection number={memo.number} request={consoleRequest} />
      <BadgeSection memo={memo} rulings={rulings} />
    </div>
  );
}
