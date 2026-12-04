import { Stamp } from '@/components/Pill';
import type { Listing, Memo } from '@/engine/types';
import { EU_RULE_URL, OFAC_RULE_URL, UK_RULE_URL, UN_RULE_URL } from '@/engine/verdicts';
import { IncompleteNotice } from './IncompleteNotice';
import { MemoSection } from './MemoSection';
import { leadNotes, listingText } from './helpers';
import { toneOf, type Ruling, type Rulings } from './rulingModel';

interface RowProps {
  regime: 'ofac' | 'uk' | 'eu' | 'un';
  title: string;
  subtitle: string;
  ruling: Ruling;
  ruleUrl: string;
  directNote: string | null;
}

function RegimeRow({ regime, title, subtitle, ruling, ruleUrl, directNote }: RowProps) {
  const { description, word } = ruling;
  const unfinished = ruling.caveat !== null;
  const tone = !ruling.loaded ? 'neutral' : unfinished ? 'possible' : toneOf(description.status);
  return (
    <li
      data-verdict={!ruling.loaded ? 'not-loaded' : unfinished ? 'incomplete' : description.status}
      className="grid gap-x-10 gap-y-3 py-6 first:pt-0 last:pb-0 md:grid-cols-[12rem_minmax(0,1fr)]"
    >
      <div>
        <h3 className="text-base font-semibold">{title}</h3>
        <a href={ruleUrl} className="link inline-flex min-h-11 items-center text-sm text-muted-foreground md:min-h-0">{subtitle}</a>
      </div>
      <div
        data-testid={`regime-${regime}`}
        data-values={JSON.stringify(description.values)}
        className="min-w-0 space-y-3"
      >
        <p data-testid={`ruling-${regime}`} className="ruling-word">
          <Stamp tone={tone} size="lg">{word}</Stamp>
          {unfinished ? <Stamp tone="possible" size="lg" className="ml-2 align-middle">INCOMPLETE</Stamp> : null}
        </p>
        <p className="max-w-[64ch] leading-relaxed">{description.headline}</p>
        {ruling.caveat ? <p className="text-sm font-semibold">{ruling.caveat}</p> : null}
        {directNote ? <p className="text-sm text-muted-foreground">{directNote}</p> : null}
        {description.blockers.length ? (
          <ul data-testid="blockers" className="blockers max-w-[72ch] space-y-3 text-sm">
            {description.blockers.map((blocker) => (
              <li key={blocker.line} data-values={JSON.stringify(blocker.values)}>
                {blocker.line}
                {blocker.paths.length ? (
                  <ul data-testid="paths" className="paths mt-1.5 space-y-1 border-l-2 border-danger/40 pl-3 text-muted-foreground">
                    {blocker.paths.map((path) => <li key={path}>{path}</li>)}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </li>
  );
}

const directNote = (listings: Listing[], prefix: string) =>
  listings.length ? `${prefix}: ${listings.map(listingText).join('; ')}.` : null;

export function RulingSection({ memo, rulings }: { memo: Memo; rulings: Rulings }) {
  const notes = leadNotes(memo);
  return (
    <MemoSection id="ruling" title="Ruling" lede="The same ownership graph under the US, UK and EU tests, each with the paths that decide it. Each rule name links to its official text.">
      <ul className="divide-y divide-border">
        <RegimeRow regime="ofac" title="OFAC" subtitle="United States, 50 Percent Rule" ruling={rulings.ofac} ruleUrl={OFAC_RULE_URL} directNote={directNote(memo.directListings, 'Listed directly')} />
        <RegimeRow regime="uk" title="UK" subtitle="OFSI, owned or controlled" ruling={rulings.uk} ruleUrl={UK_RULE_URL} directNote={directNote(memo.directUkListings, 'Designated directly')} />
        <RegimeRow regime="eu" title="EU" subtitle="Council, owned or controlled" ruling={rulings.eu} ruleUrl={EU_RULE_URL} directNote={null} />
        <RegimeRow regime="un" title="UN" subtitle="Security Council list" ruling={rulings.un} ruleUrl={UN_RULE_URL} directNote={null} />
      </ul>
      <div className="mt-6 max-w-[72ch] space-y-3">
        <IncompleteNotice incomplete={memo.incomplete} />
        {notes.length ? <p className="text-sm text-muted-foreground">{notes.join(' ')}</p> : null}
      </div>
    </MemoSection>
  );
}
