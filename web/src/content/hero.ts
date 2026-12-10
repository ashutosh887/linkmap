import type { Hero } from './types';
import { twoHopCase } from './cases';
import { formatInteger, fourRegisters, listCatchup, ofac50, usefulness } from './measured';

const stake = ({ lo, hi }: { lo: number; hi: number }) => (hi === 100 ? `${lo}% or more` : `${lo}-${hi}%`);
const both = twoHopCase.uk === twoHopCase.eu;
const matchedLists = twoHopCase.ukDob && twoHopCase.euDob ? 'the UK and EU list entries' : 'the UK list entry';
const demoText = [
  `is ${twoHopCase.onList ? 'on a list' : 'on no list'}, and its register page names ${twoHopCase.directOwners === 1 ? 'one owner' : `${twoHopCase.directOwners} owners`}, ${twoHopCase.via}.`,
  `Above it, a person filed as ${twoHopCase.party} holds ${stake(twoHopCase.top)}, and the name and birth month and year match ${matchedLists} for him (a match to review).`,
  both ? `So the UK and EU tests find it ${twoHopCase.uk}.` : `So the UK test finds it ${twoHopCase.uk} and the EU test ${twoHopCase.eu}.`,
  !twoHopCase.ofacListed && /^not blocked$/.test(twoHopCase.ofac) ? 'The US never listed him, so OFAC does not block it.' : '',
].filter(Boolean).join(' ');

export const hero = {
  title: 'Check if sanctions block a company through its owners.',
  lede: `For compliance analysts. The register page names a company; LinkMap names the person. For ${formatInteger(usefulness.confirmed)} of the ${formatInteger(usefulness.population)} UK companies whose register page names only another company as owner, LinkMap follows the chain to a person holding a confirmed 25% or more.`,
  demo: { number: twoHopCase.number, name: twoHopCase.name, text: demoText },
  headline: `The US 50% rule blocks ${ofac50.confirmed} UK companies: ${ofac50.unlisted} of them are on no list, and ${ofac50.registered} are still on the register. Across the UK, Latvian, Estonian and Slovak registers it blocks ${fourRegisters.confirmed}. The lists never catch up: UK designations since 2021 reached ${listCatchup.reached} companies through their owners, the UK list has named ${listCatchup.named}, and the other ${listCatchup.never} are still unnamed a median ${listCatchup.medianYears} years later.`,
  primary: { label: 'Screen a company', to: '/screen' },
  secondary: { label: 'See how it works', to: '/how-it-works' },
  searchLabel: 'Company number or name',
  searchPlaceholder: 'Company number or name',
  examplesLead: 'Try a real company',
} satisfies Hero;
