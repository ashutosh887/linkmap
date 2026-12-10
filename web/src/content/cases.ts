import data from '../data/cases.json';
import { formatCompanyName } from '../lib/companyName';
import { band } from '../lib/format';
import { formatInteger } from './measured';
import { NOT_FOUND_DESCRIPTION, NOT_FOUND_TITLE, clip, type RouteMeta } from '../lib/routes';

export interface CaseChain {
  path: string[];
  lo: number[];
  hi: number[];
  listed: string[];
  listedOn?: string;
  firstIsPerson?: boolean;
  closesLoop?: boolean;
}

export interface CaseFact {
  value: string;
  label: string;
  file: string;
}

export interface CaseRuling {
  regime: 'OFAC' | 'UK' | 'EU';
  word: string;
  tone: 'blocked' | 'clear' | 'neutral';
}

export interface CaseStudy {
  slug: string;
  title: string;
  summary: string;
  topic: string;
  subject: { name: string; id: string; idLabel: string };
  body: string[];
  chain: CaseChain;
  chainCaption: string;
  rulings: CaseRuling[];
  facts: CaseFact[];
  memo: { to: string; label: string };
  command: string;
}

const { hero, cases, live } = data;
const name = (text: string) => formatCompanyName(text);
const toneOf = (word: string): CaseRuling['tone'] => (/^(blocked|owned or controlled)$/i.test(word) ? 'blocked' : /^not /i.test(word) ? 'clear' : 'neutral');
const shortWord = (word: string) => word.replace(/ in what the screen could see$/, '');
const rulingsOf = (memo: { rulings: { ofac: string; uk: string; eu: string } }): CaseRuling[] =>
  (['ofac', 'uk', 'eu'] as const).map((key) => ({ regime: key.toUpperCase() as CaseRuling['regime'], word: shortWord(memo.rulings[key]), tone: toneOf(shortWord(memo.rulings[key])) }));

const heroMemo = live[hero.number as keyof typeof live] as (typeof live)['06296371'];
if (!heroMemo || !hero.links.length) throw new Error('cases.json hero needs its live memo and at least one link');
const heroVia = hero.links.slice(1).map((link) => name(link.from));
const heroMatchedBy = hero.listed.dobMatch ? 'name and birth month and year' : 'name';
const heroHoldings = hero.links.map((link, index) => `${index ? 'which holds' : 'holds'} ${band(link.lo, link.hi)} of ${name(link.to)}`).join(', ');
const heroStatus = hero.status ? ` Companies House lists it as ${hero.status.charAt(0).toLowerCase()}${hero.status.slice(1)}, and its owner record is still on the register.` : '';
const { listLookup, loop, euOnly, latvia, gleif, whatIf, twoHop } = cases;
const twoHopMemo = live[cases.twoHop.number as keyof typeof live] as (typeof live)['11305710'];
const twoHopMiddle = live[cases.twoHop.middle as keyof typeof live] as (typeof live)['04784127'];
const [twoHopParty = '', twoHopVia = ''] = cases.twoHop.ukPath;
const twoHopUk = twoHopMemo.uk.find((blocker) => blocker.name === twoHopParty);
const twoHopEu = twoHopMiddle.eu.find((blocker) => blocker.name === twoHopParty);
const twoHopTop = twoHopMemo.owners.find((owner) => owner.name === twoHopParty)?.chains[0];
if (!twoHopUk || !twoHopTop) throw new Error('cases.json two-hop case needs its UK blocker and chain');
const loopMemo = live[loop.numbers[0] as keyof typeof live] as (typeof live)['00238937'];
const euMemo = live['06296371'];
const euOwner = euMemo.owners[0];
const euChain = euOwner?.chains[0];
const gleifMemo = live['00000950'];
const gleifTop = gleifMemo.owners[0];
const gleifChain = gleifTop?.chains[0];
const lvBlocker = live['40103836713'].ofac[0];
const lvShortName = (text: string) => text.replace(/^Sabiedrība ar ierobežotu atbildību /, 'SIA ');

export const caseStudies: CaseStudy[] = [
  {
    slug: 'blocked-but-on-no-list',
    title: 'Blocked under the 50% rule, but on no list',
    summary: `${name(hero.name)} is on no sanctions list${heroVia.length ? ', and neither is the company that owns it' : ''}. The ${heroMatchedBy} of its owner ${heroVia.length ? 'at the top of the chain ' : ''}match an OFAC entry, so the OFAC 50% rule blocks it.`,
    topic: 'OFAC 50% rule',
    subject: { name: name(hero.name), id: hero.number, idLabel: 'Company' },
    body: [
      `${name(hero.name)} (${hero.number}) is on no list${heroVia.length ? `, and neither is ${heroVia.join(' or ')}` : ''}. On the register, ${hero.effective.owner} ${heroHoldings}${heroHoldings.endsWith('.') ? '' : '.'} The ${heroMatchedBy} match the entry ${hero.listed.entry}${heroVia.length ? `, which gives ${band(hero.effective.lo, hero.effective.hi)} of ${name(hero.name)} through the chain` : ''}, so the OFAC 50% rule blocks it.${heroStatus}`,
      `A list lookup finds ${listLookup.listed} of the ${listLookup.confirmed} UK companies the rule blocks. The other ${listLookup.unlisted} are on no list, and the only way to find them is to follow the register up through the owners on it. A person match is a match to review, never an identity.`,
    ],
    chain: { path: [hero.effective.owner, ...hero.links.map((link) => link.to)], lo: hero.links.map((link) => link.lo), hi: hero.links.map((link) => link.hi), listed: [hero.effective.owner], listedOn: 'OFAC', firstIsPerson: hero.links[0]?.fromKind === 'Person' },
    chainCaption: `${hero.effective.owner}'s share through the chain: ${band(hero.effective.lo, hero.effective.hi)}.`,
    rulings: rulingsOf(heroMemo),
    facts: [
      { value: `${listLookup.listed} of ${listLookup.confirmed}`, label: 'blocked UK companies that a list lookup finds', file: 'results/ofac50_counts.txt' },
      { value: String(listLookup.unlisted), label: 'blocked UK companies on no list at all', file: 'results/ofac50_counts.txt' },
      { value: band(hero.effective.lo, hero.effective.hi), label: `${hero.effective.owner}'s effective share through the chain`, file: 'results/sanctions_verdicts.tsv' },
    ],
    memo: { to: `/screen/${hero.number}`, label: 'Open the live memo' },
    command: `python3 scripts/memo.py ${hero.number}`,
  },
  {
    slug: 'two-hops-and-the-rules-disagree',
    title: 'Two hops up, and the three rules disagree',
    summary: `${name(twoHop.name)} is on no list. Two hops up is a person matched to Roman Abramovich's UK and EU entries, so the UK and EU tests reach it and the OFAC rule does not.`,
    topic: 'Three regimes',
    subject: { name: name(twoHop.name), id: twoHop.number, idLabel: 'Company' },
    body: [
      `${name(twoHop.name)} (${twoHop.number}) is on no list, and its register page names one owner, ${name(twoHopVia)} (${twoHop.middle}), also on no list. Above ${name(twoHopVia)} is ${twoHopParty}, whose name and birth month and year match the UK and EU list entries for Roman Abramovich, holding ${band(twoHopTop.lo[0] ?? 0, twoHopTop.hi[0] ?? 0)}.`,
      `The UK test asks whether one designated person holds more than 50%, and ${twoHopParty} holds ${band(twoHopUk.lo, twoHopUk.hi)}. The EU test aggregates and finds the same. The US never listed him, so the OFAC 50% rule does not block it. One graph, three answers. A name match is a lead to review, never an identity.`,
    ],
    chain: { path: twoHopTop.path, lo: twoHopTop.lo, hi: twoHopTop.hi, listed: [twoHopParty], listedOn: 'UK and EU', firstIsPerson: true },
    chainCaption: `${twoHopParty}'s share through the chain: ${band(twoHopTop.chainLo, twoHopTop.chainHi)}.`,
    rulings: rulingsOf(twoHopMemo),
    facts: [
      { value: band(twoHopTop.chainLo, twoHopTop.chainHi), label: `${twoHopParty}'s share through the chain`, file: 'results/four_regime_verdicts.tsv' },
      { value: '2', label: 'companies on the chain, neither on any list', file: 'results/four_regime_verdicts.tsv' },
    ],
    memo: { to: `/screen/${twoHop.number}`, label: 'Open the live memo' },
    command: `python3 scripts/memo.py ${twoHop.number}`,
  },
  {
    slug: 'ownership-loop',
    title: 'Two companies that each own the other',
    summary: `${name(loop.names[0] ?? '')} and ${name(loop.names[1] ?? '')} each hold most of the other.`,
    topic: 'Ownership loops',
    subject: { name: name(loop.names[0] ?? ''), id: loop.numbers[0] ?? '', idLabel: 'Company' },
    body: [
      `${name(loop.names[0] ?? '')} (${loop.numbers[0]}) and ${name(loop.names[1] ?? '')} (${loop.numbers[1]}) each hold ${band(loop.links[0]?.lo ?? 0, loop.links[0]?.hi ?? 0)} of the other on the register. Multiplied round the loop, the circular stake is ${band(loop.circular.lo, loop.circular.hi)}. No chain from either company reaches a person, so the memo names no owner at 25% or more and shows the loop instead.`,
      `Loops are common in employee-owned groups and are not wrongdoing. They are where a chain of ownership stops leading anywhere, which is why the memo flags them for review. The store holds ${formatInteger(loop.loops)} loops across ${formatInteger(loop.companies)} companies, and ${formatInteger(loop.trusteeLoops)} of them include a trustee, nominee, custodian or employee trust company.`,
    ],
    chain: { path: [...loop.names, loop.names[0] ?? ''], lo: loop.links.map((link) => link.lo), hi: loop.links.map((link) => link.hi), listed: [], closesLoop: true },
    chainCaption: `Circular stake: ${band(loop.circular.lo, loop.circular.hi)}, the product of the stakes round the loop.`,
    rulings: rulingsOf(loopMemo),
    facts: [
      { value: formatInteger(loop.loops), label: 'ownership loops in the register', file: 'results/ownership_rings.txt' },
      { value: formatInteger(loop.companies), label: 'companies that sit in a loop', file: 'results/ownership_rings.txt' },
      { value: formatInteger(loop.trusteeLoops), label: 'loops with a trustee, nominee or employee trust company', file: 'results/ownership_rings.txt' },
    ],
    memo: { to: `/screen/${loop.numbers[0]}#loops`, label: 'Open the live memo' },
    command: `python3 scripts/memo.py ${loop.numbers[0]}`,
  },
  {
    slug: 'owned-under-eu-rules-only',
    title: 'Owned or controlled under EU rules, and under no other',
    summary: `Neither OFAC nor the UK reaches ${name(euOnly.name)}. The EU test finds it owned or controlled.`,
    topic: 'EU owned or controlled',
    subject: { name: name(euOnly.name), id: euOnly.number, idLabel: 'Company' },
    body: [
      `Neither OFAC nor the UK test reaches ${name(euOnly.name)} (${euOnly.number}). ${name(euOwner?.name ?? '')}, which is on the EU list, holds ${band(euOwner?.lo ?? 0, euOwner?.hi ?? 0)} of it through ${name(euMemo.eu[0]?.name ?? '')}. The EU test adds stakes together and also counts control, so it finds the company owned or controlled.`,
      `In the store, ${formatInteger(euOnly.euOnlyCompanies)} UK companies are owned or controlled under the EU test and reached by neither OFAC nor the UK. A screen against one list would clear every one of them.`,
    ],
    chain: { path: euChain?.path ?? [], lo: euChain?.lo ?? [], hi: euChain?.hi ?? [], listed: [euOwner?.name ?? ''], listedOn: 'EU' },
    chainCaption: `${name(euOwner?.name ?? '')}'s share through the chain: ${band(euOwner?.lo ?? 0, euOwner?.hi ?? 0)}.`,
    rulings: rulingsOf(euMemo),
    facts: [
      { value: formatInteger(euOnly.euOnlyCompanies), label: 'UK companies only the EU test reaches', file: 'results/four_regime_counts.txt' },
      { value: band(euOwner?.lo ?? 0, euOwner?.hi ?? 0), label: `${name(euOwner?.name ?? '')}'s effective share`, file: 'results/cases.txt' },
    ],
    memo: { to: `/screen/${euOnly.number}`, label: 'Open the live memo' },
    command: `python3 scripts/memo.py ${euOnly.number}`,
  },
  {
    slug: 'latvian-company-with-a-listed-owner',
    title: 'A Latvian company owned outright by a listed company',
    summary: `${latvia.name} is on no list. Its sole owner is on the OFAC list.`,
    topic: 'Latvia',
    subject: { name: latvia.name, id: latvia.regcode, idLabel: 'Registration number' },
    body: [
      `${latvia.name} (${latvia.regcode}) is on no sanctions list. Its ${latvia.stake}% owner, ${lvShortName(latvia.blocker)}, is on the OFAC list, matched by ${latvia.basis}. That one link is enough for the OFAC 50% rule to reach ${latvia.name}.`,
      `The Latvian Register of Enterprises runs through the same Cypher statements as the UK register. It holds ${formatInteger(latvia.companies)} Latvian companies, and at least one regime reaches ${latvia.verdicts} of them.`,
    ],
    chain: { path: latvia.path.map(lvShortName), lo: [lvBlocker?.lo ?? latvia.stake], hi: [lvBlocker?.hi ?? latvia.stake], listed: [lvShortName(latvia.blocker)], listedOn: 'OFAC' },
    chainCaption: `Listed by OFAC, matched by ${latvia.basis}.`,
    rulings: [{ regime: 'OFAC', word: 'Blocked', tone: 'blocked' }],
    facts: [
      { value: `${latvia.stake}%`, label: `held by ${lvShortName(latvia.blocker)}`, file: 'results/lv_counts.txt' },
      { value: formatInteger(latvia.companies), label: 'Latvian companies in the store', file: 'results/lv_counts.txt' },
      { value: String(latvia.verdicts), label: 'Latvian companies at least one regime reaches', file: 'results/lv_four_regime_counts.txt' },
    ],
    memo: { to: `/lv/${latvia.regcode}`, label: 'Open the live memo' },
    command: `relate --database linkmap-lv.rl --read-only --param 'number="${latvia.regcode}"' "$(cat queries/ofac_50.cypher)"`,
  },
  {
    slug: 'parent-missing-from-the-register',
    title: 'A parent that GLEIF declares and the register leaves out',
    summary: `The PSC register stops below ${name(gleif.parent)}. GLEIF names it as the ultimate parent.`,
    topic: 'GLEIF parents',
    subject: { name: name(gleif.name), id: gleif.number, idLabel: 'Company' },
    body: [
      `The PSC register traces ${name(gleif.name)} (${gleif.number}) up to ${name(gleifTop?.name ?? '')} in the United States and stops there. GLEIF, the global register of legal entity identifiers, names ${name(gleif.parent)} as its ${gleif.parentKind} parent. ${name(gleif.parent)} appears nowhere in the company's ownership chain.`,
      `${formatInteger(gleif.absent)} of the ${formatInteger(gleif.withParent)} UK companies with a GLEIF parent have a parent their PSC chain does not reach. GLEIF records accounting consolidation and gives no percentage, so the memo lists these parents beside the chain and never multiplies them into a stake.`,
    ],
    chain: { path: [gleif.parent, ...(gleifChain?.path ?? [])], lo: [Number.NaN, ...(gleifChain?.lo ?? [])], hi: [Number.NaN, ...(gleifChain?.hi ?? [])], listed: [] },
    chainCaption: `The first link is GLEIF's declared parent, with no percentage. The rest is the PSC register.`,
    rulings: rulingsOf(gleifMemo),
    facts: [
      { value: formatInteger(gleif.absent), label: 'UK companies with a GLEIF parent their PSC chain misses', file: 'results/gleif_layer_counts.txt' },
      { value: formatInteger(gleif.outside), label: 'of those parents registered outside Companies House', file: 'results/gleif_layer_counts.txt' },
    ],
    memo: { to: `/screen/${gleif.number}#parents`, label: 'Open the live memo' },
    command: `python3 scripts/memo.py ${gleif.number}`,
  },
  {
    slug: 'what-one-designation-would-block',
    title: 'What one designation would block',
    summary: `If ${name(whatIf.party)} were designated, the 50% rule would block ${formatInteger(whatIf.confirmed)} UK companies.`,
    topic: 'What-if',
    subject: { name: name(whatIf.party), id: whatIf.number, idLabel: 'Company' },
    body: [
      `If ${name(whatIf.party)} (${whatIf.number}) alone were designated, the OFAC 50% rule would newly block ${formatInteger(whatIf.confirmed)} UK companies that it owns 50% or more of, directly or through other companies. LinkMap computes this inside a Relate transaction on a copy of the store, reruns the OFAC statement, then rolls back.`,
      `The count measures how much of the register sits under one owner. It accuses no one. For the ${whatIf.checked} owners at the top of the ranking, the transaction gave the same count as the ranking ${whatIf.agreed} times out of ${whatIf.checked}, and the store stayed unchanged each time.`,
    ],
    chain: { path: [], lo: [], hi: [], listed: [] },
    chainCaption: '',
    rulings: [],
    facts: [
      { value: formatInteger(whatIf.confirmed), label: 'UK companies newly blocked at a confirmed 50% or more', file: 'results/designation_impact.txt' },
      { value: `${whatIf.agreed} of ${whatIf.checked}`, label: 'top owners where the transaction equals the ranking', file: 'results/what_if_check.txt' },
      { value: formatInteger(whatIf.parties), label: 'owners ranked this way', file: 'results/designation_impact.txt' },
    ],
    memo: { to: '/what-if', label: 'Open the what-if ranking' },
    command: `python3 scripts/what_if.py ${whatIf.number}`,
  },
];

export const caseBySlug = (slug: string | undefined) => caseStudies.find((study) => study.slug === slug);

export const heroChain = {
  number: hero.number,
  name: name(hero.name),
  owner: hero.effective.owner,
  links: hero.links.map((link) => ({ ...link, from: name(link.from), to: name(link.to) })),
  listed: name(hero.listed.name),
  entry: hero.listed.entry,
  matchedBy: heroMatchedBy,
  status: hero.status,
  effective: { lo: hero.effective.lo, hi: hero.effective.hi },
  ofac: shortWord(heroMemo.rulings.ofac),
  uk: shortWord(heroMemo.rulings.uk),
  eu: shortWord(heroMemo.rulings.eu),
};


export const twoHopCase = {
  number: cases.twoHop.number,
  name: name(cases.twoHop.name),
  via: name(twoHopVia),
  party: twoHopParty.replace(/^(Mr|Mrs|Ms|Miss|Dr|Sir)\.? /, ''),
  top: { lo: twoHopTop.lo[0] ?? 0, hi: twoHopTop.hi[0] ?? 0 },
  directOwners: twoHopMemo.directOwners.length,
  ukDob: twoHopUk.dobMatch,
  euDob: twoHopEu?.dobMatch ?? false,
  uk: cases.twoHop.verdicts.uk,
  eu: cases.twoHop.verdicts.eu,
  ofac: cases.twoHop.verdicts.ofac,
  ofacListed: twoHopMemo.ofacListed.length > 0,
  onList: cases.twoHop.onList,
};

export const caseMeta = (slug: string): RouteMeta => {
  const study = caseBySlug(slug);
  if (!study) return { path: `/cases/${slug}`, title: NOT_FOUND_TITLE, description: NOT_FOUND_DESCRIPTION };
  const full = `${study.title} | LinkMap`;
  return {
    path: `/cases/${study.slug}`,
    title: full.length < 60 ? full : clip(study.title, 59),
    description: clip(`${study.summary} ${study.body[0] ?? ''}`, 158),
    image: '/og/results.png',
    crumb: study.title,
  };
};
