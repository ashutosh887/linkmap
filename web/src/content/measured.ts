import storeInfo from '../../../results/store_info.json';
import schemaCountsFile from '../../../results/schema_counts.json';
import shardStatsText from '../../../results/shard_stats.txt?raw';
import parityText from '../../../results/web_api_parity_local.txt?raw';
import liveParityText from '../../../results/web_api_parity.txt?raw';
import fourRegimeText from '../../../results/four_regime_counts.txt?raw';
import gleifText from '../../../results/gleif_layer_counts.txt?raw';
import timingText from '../../../results/web_api_timing.txt?raw';
import ofac50Text from '../../../results/ofac50_counts.txt?raw';
import fourRegisterText from '../../../results/four_register_headline.txt?raw';
import verdictText from '../../../results/sanctions_verdict_counts.txt?raw';
import usefulnessText from '../../../results/usefulness.txt?raw';
import walkText from '../../../results/independent_walk.txt?raw';
import evalText from '../../../results/eval_results.txt?raw';
import memoTimingText from '../../../results/memo_timing.txt?raw';
import incompleteText from '../../../results/incomplete_counts.txt?raw';
import oneAwayText from '../../../results/one_away_counts.txt?raw';
import ringsText from '../../../results/ownership_rings.txt?raw';
import whatIfText from '../../../results/what_if_check.txt?raw';
import whatIfHandText from '../../../results/what_if_handcheck.txt?raw';
import portfolioText from '../../../results/portfolio_check.txt?raw';
import personText from '../../../results/person_matching.txt?raw';
import transfersText from '../../../results/post_designation_transfers.txt?raw';
import flagsText from '../../../results/psc_flags_counts.txt?raw';
import searchText from '../../../results/search_timing.txt?raw';
import joinText from '../../../results/sanctions_join_counts.txt?raw';
import badgeText from '../../../results/badge_check.txt?raw';
import handcheckText from '../../../results/handcheck_live.txt?raw';
import ringsLiveText from '../../../results/rings_handcheck_live.txt?raw';
import savedQueriesText from '../../../results/saved_queries_check.txt?raw';
import boltText from '../../../results/bolt_check.txt?raw';
import extensionText from '../../../results/extension_counts.txt?raw';
import graphText from '../../../results/graph_counts.txt?raw';
import ceasedText from '../../../results/ceased_edges_counts.txt?raw';
import mcpText from '../../../results/mcp_transcript.txt?raw';
import roundtripText from '../../../results/neo4j_roundtrip.txt?raw';
import gdsText from '../../../results/neo4j_gds.txt?raw';
import globalBuildText from '../../../results/global_build.txt?raw';
import globalParentsText from '../../../results/global_listed_parent_counts.txt?raw';
import globalParityText from '../../../results/global_parity.txt?raw';
import latviaText from '../../../results/lv_counts.txt?raw';
import latviaRegimeText from '../../../results/lv_four_regime_counts.txt?raw';
import estoniaText from '../../../results/ee_counts.txt?raw';
import slovakiaText from '../../../results/sk_counts.txt?raw';
import agentAbText from '../../../results/agent_ab_summary_deepseek-v3.2.txt?raw';
import httpText from '../../../results/relate_http_check.txt?raw';
import crossborderText from '../../../results/crossborder_chains.txt?raw';
import contractsText from '../../../results/contracts_counts.txt?raw';
import forecastText from '../../../results/forecast_score.txt?raw';
import upstreamText from '../../../results/relate_upstream.txt?raw';
import footprintText from '../../../results/relate_footprint.txt?raw';
import interactionLiveText from '../../../results/web_interaction_check_live.txt?raw';
import liveSourceText from '../../../results/live_source_check.txt?raw';
import directOwnerText from '../../../results/direct_owner_screen.txt?raw';
import listCatchupText from '../../../results/list_catchup.txt?raw';
import readmeNumbersFile from '../../../results/readme_numbers.json';
import memoPlansText from '../../../results/memo_plans.txt?raw';
import setAsideText from '../../../results/setaside_check.txt?raw';
import ceasedParityText from '../../../results/ceased_chain_parity.txt?raw';
import asOfText from '../../../results/asof_replay.txt?raw';
import sqlBaselineText from '../../../results/sql_baseline.txt?raw';
import mutationText from '../../../results/mutation_check.txt?raw';
import citecheckText from '../../../results/citecheck.txt?raw';
import ciGateText from '../../../results/ci_gate_example.txt?raw';
import consoleGuardText from '../../../results/console_guard_check.txt?raw';
import controlFlagsText from '../../../results/opensanctions_control_check.txt?raw';
import nameLeadText from '../../../results/name_lead_effect.txt?raw';
import blindText from '../../../results/blind_check.txt?raw';
import abStoreFile from '../data/ab_store.json';
import { formatInteger } from './numberFormat';

export { formatInteger, of } from './numberFormat';

const capturedPair = (text: string, file: string, pattern: RegExp): [number, number] => {
  const match = text.match(pattern);
  if (!match?.[1]) throw new Error(`${file} has no line matching ${pattern}`);
  return [Number(match[1]), Number(match[2] ?? Number.NaN)];
};
const captured = (text: string, file: string, pattern: RegExp): number => capturedPair(text, file, pattern)[0];
const capturedCountAndShare = (text: string, file: string, pattern: RegExp): [number, string] => {
  const match = text.match(pattern);
  if (!match?.[1] || !match[2]) throw new Error(`${file} has no line matching ${pattern}`);
  return [Number(match[1]), `${match[2]}%`];
};
const capturedText = (text: string, file: string, pattern: RegExp): string => {
  const match = text.match(pattern);
  if (!match?.[1]) throw new Error(`${file} has no line matching ${pattern}`);
  return match[1];
};
const countedLines = (text: string, file: string, pattern: RegExp): number => {
  const count = text.split('\n').filter((line) => pattern.test(line)).length;
  if (count === 0) throw new Error(`${file} has no line matching ${pattern}`);
  return count;
};

const keyValues = (text: string): Record<string, number> =>
  Object.fromEntries(text.split('\n').filter((line) => line.includes(': ')).map((line) => {
    const [key, value] = line.split(': ');
    return [key, Number(value)];
  }));

const parityLine = (text: string, file: string, label: string): { matched: number; total: number } => {
  const [matched, total] = capturedPair(text, file, new RegExp(`memos identical, ${label}[^:]*: (\\d+)/(\\d+)`));
  return { matched, total };
};

export const store = {
  bytes: storeInfo.bytes,
  sha256: storeInfo.sha256,
  snapshot: storeInfo.snapshot_date,
  liveChecked: capturedText(liveSourceText, 'results/live_source_check.txt', /^run finished: (\d{4}-\d{2}-\d{2}) /m),
  listsFetched: capturedText(liveSourceText, 'results/live_source_check.txt', /^source \d+: OFAC SDN list, .*?fetched (\d{4}-\d{2}-\d{2}) /m),
  sizeLabel: `${(storeInfo.bytes / 1e6).toFixed(1)} MB`,
};

export const schemaCountsMeasured: { nodes: Record<string, number>; relationships: Record<string, number> } = schemaCountsFile;

export const shardStats = keyValues(shardStatsText);

const PARITY = 'results/web_api_parity_local.txt';
export const parity = {
  random: parityLine(parityText, PARITY, 'random sample'),
  screened: parityLine(parityText, PARITY, 'companies with an'),
  loops: parityLine(parityText, PARITY, 'every company in an ownership loop'),
};

export const liveParity = { random: parityLine(liveParityText, 'results/web_api_parity.txt', 'random sample') };

const regimeCompanies = captured(fourRegimeText, 'results/four_regime_counts.txt', /^\[all-blockers\] companies with a verdict under at least one regime: (\d+)$/m);
const [euOwned, euPossible] = capturedPair(fourRegimeText, 'results/four_regime_counts.txt', /^\[all-blockers\] EU owned or controlled: (\d+); possible only: (\d+)$/m);
const euOnly = captured(fourRegimeText, 'results/four_regime_counts.txt', /^\[all-blockers\] EU owned or controlled with no verdict under OFAC, UK or UN: (\d+)$/m);
const euCompanyOwned = captured(fourRegimeText, 'results/four_regime_counts.txt', /^\[company-blockers-only\] EU owned or controlled: (\d+);/m);
const ofacUkEu = captured(fourRegimeText, 'results/four_regime_counts.txt', /^\[all-blockers\] {5}1110: (\d+)$/m);

export const regimes = { companies: regimeCompanies, euOwned, euPossible, euOnly, euCompanyOwned, ofacUkEu };

const ukLeis = captured(gleifText, 'results/gleif_layer_counts.txt', /^UK LEIs \(registration authority RA000585\) matched to a Company node by number: (\d+)$/m);
const withParent = captured(gleifText, 'results/gleif_layer_counts.txt', /^matched UK LEIs with a GLEIF parent: (\d+)$/m);
const absent = captured(gleifText, 'results/gleif_layer_counts.txt', /^matched UK LEIs with at least one GLEIF parent absent from their PSC chain[^:]*: (\d+)$/m);
const [absentParents, outsideCh] = capturedPair(gleifText, 'results/gleif_layer_counts.txt', /^distinct absent parents: (\d+); registered outside Companies House: (\d+)$/m);

export const gleif = { ukLeis, withParent, absent, absentParents, outsideCh };

const TIMING = 'results/web_api_timing.txt';
const [openMedian] = capturedPair(timingText, TIMING, /^open to memo data \(pull, import and all queries\), ms wall: median (\d+), p95 (\d+)/m);
const [queryMedian] = capturedPair(timingText, TIMING, /^memo query time in WASM, ms: median ([\d.]+), p95 ([\d.]+)/m);
const [coldMs] = capturedPair(timingText, TIMING, /^cold: navigation to first memo on screen, ms: (\d+) \(page script clock (\d+)\)/m);
const [opened] = capturedPair(timingText, TIMING, /^memos opened: (\d+) \((\d+) needed a shard fetch/m);

export const liveTiming = { openMedian, queryMedian, coldMs, opened };

const OFAC50 = 'results/ofac50_counts.txt';
const ofacScope = (scope: string, label: string): number =>
  captured(ofac50Text, OFAC50, new RegExp(`^${scope} ${label.replace(/[()>=<]/g, '\\$&')}: (\\d+)$`, 'm'));

const FOUR_REGISTERS = 'results/four_register_headline.txt';
const fourRegisterLine = capturedText(fourRegisterText, FOUR_REGISTERS, /^(four registers: .+)$/m);
export const fourRegisters = {
  confirmed: captured(fourRegisterLine, FOUR_REGISTERS, /confirmed blocked (\d+);/),
};

export const ofac50 = {
  confirmed: ofacScope('company-and-dob-matched-person-blockers', 'confirmed (lo>=50)'),
  listed: ofacScope('company-and-dob-matched-person-blockers', 'confirmed and directly listed'),
  unlisted: ofacScope('company-and-dob-matched-person-blockers', 'confirmed, blocked but on no list'),
  registered: ofacScope('company-and-dob-matched-person-blockers', 'confirmed and still on the register (not dissolved)'),
  registeredUnlisted: ofacScope('company-and-dob-matched-person-blockers', 'confirmed, on the register, blocked but on no list'),
  possible: ofacScope('company-and-dob-matched-person-blockers', 'possible only (lo<50, hi>=50)'),
  allConfirmed: ofacScope('all-blockers', 'confirmed (lo>=50)'),
  weakExcluded: captured(ofac50Text, OFAC50, /^weakly listed nodes \(excluded\) Company: (\d+)$/m),
};

const VERDICTS = 'results/sanctions_verdict_counts.txt';
const verdictScope = (scope: string) => {
  const row = (label: string): number => captured(verdictText, VERDICTS, new RegExp(`^\\[${scope}\\] ${label}: (\\d+)$`, 'm'));
  return {
    total: row('companies with a verdict under either regime'),
    ofacOnly: row('OFAC blocked / UK not owned or controlled'),
    both: row('OFAC blocked / UK owned or controlled'),
    ukOnly: row('OFAC not blocked / UK owned or controlled'),
    ofacPossible: row('OFAC possibly blocked / UK not owned or controlled'),
    ofacBlocked: row('OFAC blocked \\(aggregate lo >= 50\\)'),
  };
};

export const verdicts = {
  companies: verdictScope('company-blockers-only'),
  all: verdictScope('all-blockers'),
  dob: verdictScope('company-and-dob-matched-person-blockers'),
};

const USEFULNESS = 'results/usefulness.txt';
const [usefulConfirmed, usefulConfirmedPct] = capturedCountAndShare(usefulnessText, USEFULNESS, /^Named natural person, confirmed \(eff_lo >= 25\): (\d+) \(([\d.]+)%\)$/m);
const [usefulEither, usefulEitherPct] = capturedCountAndShare(usefulnessText, USEFULNESS, /^Confirmed or possible: (\d+) \(([\d.]+)%\)$/m);

export const usefulness = {
  population: captured(usefulnessText, USEFULNESS, /^- Companies with a corporate-only PSC page: (\d+)$/m),
  confirmed: usefulConfirmed,
  confirmedPct: usefulConfirmedPct,
  either: usefulEither,
  eitherPct: usefulEitherPct,
  endsAtCompany: captured(usefulnessText, USEFULNESS, /^ {2}of which at least one chain exists[^:]*: (\d+)$/m),
  noChain: captured(usefulnessText, USEFULNESS, /^ {2}of which no complete OWNS chain within 4 hops[^:]*: (\d+)$/m),
};

const DIRECT_OWNER = 'results/direct_owner_screen.txt';
export const directOwnerScreen = {
  blocked: captured(directOwnerText, DIRECT_OWNER, /^OFAC blocked: (\d+)$/m),
  unlisted: captured(directOwnerText, DIRECT_OWNER, /^OFAC blocked, on no list: (\d+)$/m),
  caught: captured(directOwnerText, DIRECT_OWNER, /^on no list, a listed party among its direct owners[^:]*: (\d+)$/m),
  chainOnly: captured(directOwnerText, DIRECT_OWNER, /^on no list, found only through a chain of companies: (\d+)$/m),
  chainOnlyRegistered: captured(directOwnerText, DIRECT_OWNER, /^on no list, found only through a chain, still on the register: (\d+)$/m),
  chainOnlyMiddleGone: captured(directOwnerText, DIRECT_OWNER, /^on no list, found only through a chain whose middle company is off the register[^:]*: (\d+)$/m),
};

const LIST_CATCHUP = 'results/list_catchup.txt';
export const listCatchup = {
  reached: captured(listCatchupText, LIST_CATCHUP, /^companies owned or controlled from the day of a UK designation, not the day before: (\d+)$/m),
  named: captured(listCatchupText, LIST_CATCHUP, /^named by the UK list on the day or later: (\d+)$/m),
  never: captured(listCatchupText, LIST_CATCHUP, /^never named by the UK list: (\d+)$/m),
  stillOwned: captured(listCatchupText, LIST_CATCHUP, /^never named by the UK list and still owned or controlled today: (\d+)$/m),
  medianYears: capturedText(listCatchupText, LIST_CATCHUP, /^never named: median days since the designation: \d+ \(([\d.]+) years\)$/m),
};

const WALK = 'results/independent_walk.txt';
const [walkAgree, walkTotal] = capturedPair(walkText, WALK, /^total agree: (\d+) of (\d+)$/m);
const [walkChainAgree, walkChainTotal] = capturedPair(walkText, WALK, /^full store: companies with hi>=50, independent \d+, store \d+, agree (\d+) of (\d+)$/m);

export const independentWalk = {
  agree: walkAgree,
  total: walkTotal,
  random: captured(walkText, WALK, /^random sample agree: (\d+) of \d+/m),
  verdict: captured(walkText, WALK, /^verdict companies agree: (\d+) of \d+/m),
  chainAgree: walkChainAgree,
  chainTotal: walkChainTotal,
};

const EVAL = 'results/eval_results.txt';
const [holdoutConfirmed, holdoutConfirmedPct] = capturedCountAndShare(evalText, EVAL, /^LinkMap confirmed \(eff_lo >= 25\): (\d+) \(([\d.]+)%\)$/m);
const [holdoutPossible, holdoutPossiblePct] = capturedCountAndShare(evalText, EVAL, /^LinkMap possible only[^:]*: (\d+) \(([\d.]+)%\)$/m);
const [holdoutOverlap, holdoutOverlapPct] = capturedCountAndShare(evalText, EVAL, /^LinkMap computed band overlaps declared band: (\d+) \(([\d.]+)%\)$/m);

export const holdout = {
  size: captured(evalText, EVAL, /^Results \(n = (\d+)\)$/m),
  confirmed: holdoutConfirmed,
  confirmedPct: holdoutConfirmedPct,
  possible: holdoutPossible,
  possiblePct: holdoutPossiblePct,
  overlap: holdoutOverlap,
  overlapPct: holdoutOverlapPct,
  missed: captured(evalText, EVAL, /^LinkMap missed: (\d+)$/m),
};

const MEMO = 'results/memo_timing.txt';
export const memoTiming = {
  companies: captured(memoTimingText, MEMO, /^companies: (\d+) random/m),
  seed: captured(memoTimingText, MEMO, /seed (\d+)$/m),
  minMs: captured(memoTimingText, MEMO, /^full_memo_min_ms: ([\d.]+)/m),
  medianMs: captured(memoTimingText, MEMO, /^full_memo_median_ms: ([\d.]+)$/m),
  maxMs: captured(memoTimingText, MEMO, /^full_memo_max_ms: ([\d.]+)$/m),
  witnessEdges: captured(memoTimingText, MEMO, /^witness_n_edges: (\d+)$/m),
  witnessCountMs: captured(memoTimingText, MEMO, /^witness_n_count_ms: ([\d.]+)/m),
};

const INCOMPLETE = 'results/incomplete_counts.txt';
const [incompleteTotal, incompletePct] = capturedCountAndShare(incompleteText, INCOMPLETE, /^companies INCOMPLETE, branch or root rule: (\d+) \(([\d.]+)%\)$/m);
const [incompleteBranch, incompleteBranchPct] = capturedCountAndShare(incompleteText, INCOMPLETE, /^companies INCOMPLETE by a branch: (\d+) \(([\d.]+)%\)$/m);

export const incomplete = {
  companies: captured(incompleteText, INCOMPLETE, /^companies in linkmap\.rl: (\d+)$/m),
  total: incompleteTotal,
  pct: incompletePct,
  branch: incompleteBranch,
  branchPct: incompleteBranchPct,
  external: captured(incompleteText, INCOMPLETE, /^ {2}with a branch ending outside the UK register data[^:]*: (\d+)$/m),
  root: captured(incompleteText, INCOMPLETE, /^companies INCOMPLETE by the root rule: (\d+)$/m),
  controlOnly: captured(incompleteText, INCOMPLETE, /^ {2}only a control record, no ownership stake: (\d+)$/m),
  noOwner: captured(incompleteText, INCOMPLETE, /^ {2}no owner and no register statement: (\d+)$/m),
  ownerUnknown: captured(incompleteText, INCOMPLETE, /^ {2}owner unknown or unconfirmed statement: (\d+)$/m),
};

const ONE_AWAY = 'results/one_away_counts.txt';
const [oneAwayShown, oneAwayPct] = capturedCountAndShare(oneAwayText, ONE_AWAY, /^companies whose memo shows a One designation away section: (\d+) \(([\d.]+)%\)$/m);

export const oneAway = {
  shown: oneAwayShown,
  pct: oneAwayPct,
  atLeastTwo: captured(oneAwayText, ONE_AWAY, /^companies with at least 2 such parties: (\d+)$/m),
  moreThanFive: captured(oneAwayText, ONE_AWAY, /^companies with more than 5 such parties[^:]*: (\d+)$/m),
};

const RINGS = 'results/ownership_rings.txt';
const [loopsTotal, loopCompanies] = capturedPair(ringsText, RINGS, /^loops in all: (\d+), on (\d+) distinct companies$/m);

export const loops = {
  total: loopsTotal,
  companies: loopCompanies,
  pairs: captured(ringsText, RINGS, /^pairs \(A owns B and B owns A\): (\d+)$/m),
  pairsMajority: captured(ringsText, RINGS, /^pairs with a lower bound of 50% or more both ways: (\d+)$/m),
  threes: captured(ringsText, RINGS, /^three-company loops \(A owns B, B owns C, C owns A\): (\d+)$/m),
  listed: captured(ringsText, RINGS, /^loops with a member on a sanctions list \([^)]*\): (\d+)$/m),
  flagged: captured(ringsText, RINGS, /^loops with a member that carries a current register flag: (\d+)$/m),
  trustee: captured(ringsText, RINGS, /^loops with a trustee, nominee, custodian or EOT company[^:]*: (\d+)$/m),
};

const [whatIfAgree, whatIfTotal] = capturedPair(whatIfText, 'results/what_if_check.txt', /^agree with a clean rollback: (\d+) of (\d+)$/m);
const [whatIfStanding, whatIfSampled] = capturedPair(whatIfHandText, 'results/what_if_handcheck.txt', /^(\d+) of (\d+) sampled reached companies still show/m);

export const whatIf = { agree: whatIfAgree, total: whatIfTotal, standing: whatIfStanding, sampled: whatIfSampled };

const PORTFOLIO = 'results/portfolio_check.txt';
const [portfolioEqual, portfolioTotal] = capturedPair(portfolioText, PORTFOLIO, /^verdicts equal: (\d+) of (\d+)$/m);

export const portfolioCheck = {
  equal: portfolioEqual,
  total: portfolioTotal,
  wallSeconds: captured(portfolioText, PORTFOLIO, /^total wall time: ([\d.]+) s$/m),
  medianMs: captured(portfolioText, PORTFOLIO, /^median per-company ms: ([\d.]+)$/m),
  shardFetches: captured(portfolioText, PORTFOLIO, /^shard fetches: (\d+)$/m),
};

const PERSON = 'results/person_matching.txt';
const personList = (list: string) => {
  const row = (label: string): number => captured(personText, PERSON, new RegExp(`^\\[${list}\\] ${label}: (\\d+)`, 'm'));
  const before = row('person leads before \\(edges / persons\\)');
  const after = row('person edges after \\(edges / persons\\)');
  const review = row('dob_match edges after, total \\(edges / persons\\)');
  return { before, after, review, leads: after - review, dropped: row('dropped \\(list DOBs exclude the PSC birth month/year\\)'), newByVector: row('new dob_match edges found by vector SEARCH') };
};
const [handSampled, handPool] = capturedPair(personText, PERSON, /^hand-check: seed \d+, (\d+) of (\d+) dob_match edges/m);

export const personMatching = {
  ofac: personList('OFAC SDN'),
  uk: personList('UK list'),
  hand: {
    sampled: handSampled,
    pool: handPool,
    nameAgrees: captured(personText, PERSON, /^hand-check name agrees: (\d+)$/m),
    dobAgrees: captured(personText, PERSON, /^hand-check DOB month and year agree with the list text: (\d+)$/m),
  },
};

const TRANSFERS = 'results/post_designation_transfers.txt';
const [transfersLive, transfersLiveTotal] = capturedPair(transfersText, TRANSFERS, /^hand-check on the live Companies House PSC pages: (\d+) of (\d+) cases confirmed/m);

export const transfers = {
  cases: captured(transfersText, TRANSFERS, /^context: (\d+) cases at any lag/m),
  within30: captured(transfersText, TRANSFERS, /^window 30 days: (\d+) cases/m),
  within90: captured(transfersText, TRANSFERS, /^window 90 days: (\d+) cases/m),
  within180: captured(transfersText, TRANSFERS, /^window 180 days: (\d+) cases/m),
  live: transfersLive,
  liveTotal: transfersLiveTotal,
  checked: capturedText(transfersText, TRANSFERS, /^check date: (\S+)$/m),
};

export const flags = {
  companies: captured(flagsText, 'results/psc_flags_counts.txt', /^companies in store with at least one current flag: (\d+)$/m),
  edges: captured(flagsText, 'results/psc_flags_counts.txt', /^HAS_FLAG edges: (\d+)$/m),
};

const SEARCH = 'results/search_timing.txt';
const [selvicSearchMs, selvicWallMs] = capturedPair(searchText, SEARCH, /^'selvic shipping': rows \d+, [^,]+, search_ms median (\d+) \([^)]*\), wall_ms median (\d+)$/m);

export const searchTiming = {
  selvicSearchMs,
  selvicWallMs,
  unmatchedWallMs: captured(searchText, SEARCH, /^'zzqxv unmatched': rows 0, [^,]+, search_ms median \d+ \([^)]*\), wall_ms median (\d+)$/m),
  endToEndMs: captured(searchText, SEARCH, /^end to end, search\.py 'selvic shipping' --pick 1[^:]*: exit 0, (\d+) ms wall$/m),
};

const JOIN = 'results/sanctions_join_counts.txt';
export const sanctionsJoin = {
  ofacParsed: captured(joinText, JOIN, /^ofac_numbers_parsed: (\d+)$/m),
  ofacFound: captured(joinText, JOIN, /^ofac_numbers_verified_in_companies_house: (\d+)$/m),
  ofacMissing: captured(joinText, JOIN, /^ofac_numbers_not_in_companies_house: (\d+)$/m),
  ukParsed: captured(joinText, JOIN, /^uk_numbers_parsed: (\d+)$/m),
  ukFound: captured(joinText, JOIN, /^uk_numbers_verified_in_companies_house: (\d+)$/m),
  ukMissing: captured(joinText, JOIN, /^uk_numbers_not_in_companies_house: (\d+)$/m),
};

const [badgePassed, badgeTotal] = capturedPair(badgeText, 'results/badge_check.txt', /^badge check: (\d+) of (\d+) passed$/m);
export const badge = { passed: badgePassed, total: badgeTotal, height: captured(badgeText, 'results/badge_check.txt', /badge \d+x(\d+),/) };

const [chainsStanding, chainsChecked] = capturedPair(handcheckText, 'results/handcheck_live.txt', /^(\d+) of (\d+) still standing$/m);
export const liveChains = { standing: chainsStanding, total: chainsChecked, checked: capturedText(handcheckText, 'results/handcheck_live.txt', /^check date: (\S+)$/m) };

const [loopsStanding, loopsChecked] = capturedPair(ringsLiveText, 'results/rings_handcheck_live.txt', /^(\d+) of (\d+) ownership loops still standing/m);
export const liveLoops = { standing: loopsStanding, total: loopsChecked, checked: capturedText(ringsLiveText, 'results/rings_handcheck_live.txt', /^check date: (\S+)$/m) };

const SAVED = 'results/saved_queries_check.txt';
const [savedPassed, savedRunnable] = capturedPair(savedQueriesText, SAVED, /^passed: (\d+) of (\d+) runnable queries$/m);
const savedPictures = countedLines(savedQueriesText, SAVED, /^(PASS|FAIL) \d+\. Picture:/);
const savedSetters = countedLines(savedQueriesText, SAVED, /^SKIP \d+\. Set the company:/);
export const savedQueries = {
  entries: captured(savedQueriesText, SAVED, /, (\d+) entries, each run read-only/),
  passed: savedPassed,
  runnable: savedRunnable,
  pictures: savedPictures,
  setters: savedSetters,
  statements: savedRunnable - savedPictures,
};

const BOLT = 'results/bolt_check.txt';
export const bolt = {
  readySeconds: captured(boltText, BOLT, /^relate serve --bolt ready in ([\d.]+) s$/m),
  agent: capturedText(boltText, BOLT, /server agent: (\S+),/),
  protocol: capturedText(boltText, BOLT, /protocol ([\d.]+)$/m),
  companies: captured(boltText, BOLT, /^nodes Company: (\d+)$/m),
};

const EXTENSION = 'results/extension_counts.txt';
const extensionCompared = countedLines(extensionText, EXTENSION, /^(?!key \|)[^=].* \| .* \| .* \| \w+$/);
export const extension = {
  compared: extensionCompared,
  matched: countedLines(extensionText, EXTENSION, /^[^=].* \| .* \| .* \| match$/),
  verdict: capturedText(extensionText, EXTENSION, /^verdict: (\w+)$/m),
  uncompactedMb: (captured(extensionText, EXTENSION, /^store bytes \(not compared\): extension (\d+)/m) / 1e6).toFixed(1),
  buildWall: capturedText(extensionText, EXTENSION, /relate run linkmap took (\S+) wall/),
};

const GRAPH = 'results/graph_counts.txt';
export const graphCounts = {
  chainPaths: captured(graphText, GRAPH, /^chain paths: (\d+)$/m),
  external: captured(graphText, GRAPH, /^nodes Company external=true: (\d+)$/m),
  unnamed: captured(graphText, GRAPH, /^nodes Company with null name: (\d+)$/m),
};

export const ceasedEdges = captured(ceasedText, 'results/ceased_edges_counts.txt', /^OWNED_edges: (\d+)$/m);

export const mcpQuestions = countedLines(mcpText, 'results/mcp_transcript.txt', /^question \d+: /);

const ROUNDTRIP = 'results/neo4j_roundtrip.txt';
export const roundtrip = {
  neo4j: capturedText(roundtripText, ROUNDTRIP, /^Neo4j ([\d.]+) community/m),
  countsMatch: capturedText(roundtripText, ROUNDTRIP, /^counts match: (\w+)$/m) === 'True',
  memoIdentical: capturedText(roundtripText, ROUNDTRIP, /^memo identical: (\w+)$/m) === 'True',
};

const GDS = 'results/neo4j_gds.txt';
const [gdsComponents, nxComponents] = capturedPair(gdsText, GDS, /GDS components with 2 or more nodes: (\d+); networkx: (\d+)/);
const [pageRankShared, pageRankTop] = capturedPair(gdsText, GDS, /top 10 shared: (\d+) of (\d+)/);
export const gds = {
  neo4j: capturedText(gdsText, GDS, /^Neo4j ([\d.]+) community/m),
  components: gdsComponents,
  networkxComponents: nxComponents,
  pageRankShared,
  pageRankTop,
  groupMembers: captured(gdsText, GDS, /^GroupScope nodes in Neo4j: (\d+)$/m),
};

const GLOBAL_BUILD = 'results/global_build.txt';
const GLOBAL_PARITY = 'results/global_parity.txt';
const [globalParityEqual, globalParityTotal] = capturedPair(globalParityText, GLOBAL_PARITY, /^all: (\d+)\/(\d+) equal/m);
export const globalStore = {
  leis: captured(globalBuildText, GLOBAL_BUILD, /^LEI records read: (\d+)$/m),
  entities: captured(globalBuildText, GLOBAL_BUILD, /^screening graph [^:]*: (\d+) entities$/m),
  parents: captured(globalBuildText, GLOBAL_BUILD, /loaded (\d+); endpoint not in level 1/),
  listedParents: captured(globalParentsText, 'results/global_listed_parent_counts.txt', /^entities with a listed parent: (\d+)/m),
  parity: { matched: globalParityEqual, total: globalParityTotal },
};

const LATVIA = 'results/lv_counts.txt';
export const latvia = {
  companies: captured(latviaText, LATVIA, /^\s*Latvian-registered companies: (\d+)$/m),
  owns: captured(latviaText, LATVIA, /^\s*OWNS edges: (\d+);/m),
  verdicts: captured(latviaRegimeText, 'results/lv_four_regime_counts.txt', /^\[all-blockers\] companies with a verdict under at least one regime: (\d+)$/m),
};



const countryCounts = (text: string, file: string, adjective: string) => ({
  companies: captured(text, file, new RegExp(`^\\s*${adjective}-registered companies: (\\d+)$`, 'm')),
  owns: captured(text, file, /^\s*OWNS edges: (\d+);/m),
  verdicts: captured(text, file, /^\s*\[all-blockers\] companies with a verdict under at least one regime: (\d+)$/m),
});

export const estonia = countryCounts(estoniaText, 'results/ee_counts.txt', 'Estonian');
export const slovakia = countryCounts(slovakiaText, 'results/sk_counts.txt', 'Slovak');

const AGENT_AB = 'results/agent_ab_summary_deepseek-v3.2.txt';
const [agentGraph, agentQuestions] = capturedPair(agentAbText, AGENT_AB, /^arm graph: (\d+) of (\d+) correct/m);
export const agentAb = {
  graph: agentGraph,
  flat: captured(agentAbText, AGENT_AB, /^arm flat: (\d+) of \d+ correct/m),
  questions: agentQuestions,
  model: capturedText(agentAbText, AGENT_AB, /^model: (\S+)/m),
};

const CONTRACTS = 'results/contracts_counts.txt';
const [contractAwards, contractSuppliers] = capturedPair(contractsText, CONTRACTS, /^INCOMPLETE, the controlling chain ends at a company registered outside the UK \(headline\): awards (\d+), unique suppliers (\d+),/m);
export const contracts = { awards: contractAwards, suppliers: contractSuppliers };

const HTTP = 'results/relate_http_check.txt';
const [httpPassed, httpTotal] = capturedPair(httpText, HTTP, /^(\d+) of (\d+) passed$/m);
export const httpCheck = { passed: httpPassed, total: httpTotal };

const CROSSBORDER = 'results/crossborder_chains.txt';
export const crossborder = {
  links: captured(crossborderText, CROSSBORDER, /links kept \(.*\): (\d+)$/m),
  companies: captured(crossborderText, CROSSBORDER, /distinct companies held through a cross-border link \(.*\): (\d+)$/m),
  twoBorders: captured(crossborderText, CROSSBORDER, /chains crossing two borders \(.*\): (\d+)$/m),
};

const FORECAST = 'results/forecast_score.txt';
const [forecastHits, forecastTotal] = capturedPair(forecastText, FORECAST, /^hits: (\d+) of (\d+) forecast companies/m);
export const forecast = {
  total: forecastTotal,
  hits: forecastHits,
  frozen: capturedText(forecastText, FORECAST, /^forecast: \S+, frozen (\d{4}-\d{2}-\d{2})/m),
  scored: capturedText(forecastText, FORECAST, /^scored: (\d{4}-\d{2}-\d{2})/m),
};

const UPSTREAM = 'results/relate_upstream.txt';
export const upstream = {
  filed: captured(upstreamText, UPSTREAM, /^issues filed: (\d+);/m),
  merged: captured(upstreamText, UPSTREAM, /^issues filed: \d+;.*[;,] fix merged (\d+)/m),
  coauthored: captured(upstreamText, UPSTREAM, /^issues filed: \d+;.*co-authored fix merged (\d+)/m),
};

const FOOTPRINT = 'results/relate_footprint.txt';
const [footprintUsed, footprintTotal] = capturedPair(footprintText, FOOTPRINT, /^used: (\d+) of (\d+) families$/m);
export const footprint = { used: footprintUsed, total: footprintTotal };

const INTERACTION_LIVE = 'results/web_interaction_check_live.txt';
const [interactionPassed, interactionTotal] = capturedPair(interactionLiveText, INTERACTION_LIVE, /^(\d+) of (\d+) passed$/m);
export const interactionLive = { passed: interactionPassed, total: interactionTotal };

const LIVE_SOURCE = 'results/live_source_check.txt';
const [liveSourceIntact, liveSourceCompanies] = capturedPair(liveSourceText, LIVE_SOURCE, /^companies whose chain is intact today: (\d+) of (\d+)$/m);
export const liveSource = {
  checked: capturedText(liveSourceText, LIVE_SOURCE, /^run finished: (\d{4}-\d{2}-\d{2}) /m),
  hops: captured(liveSourceText, LIVE_SOURCE, /^hops checked: (\d+)$/m),
  matching: captured(liveSourceText, LIVE_SOURCE, /^hops matching: (\d+)$/m),
  intact: liveSourceIntact,
  companies: liveSourceCompanies,
};

const README_NUMBERS = 'results/readme_numbers.json';
if (typeof readmeNumbersFile.claims !== 'number' || !Array.isArray(readmeNumbersFile.disagreements)) throw new Error(`${README_NUMBERS} has no claims count or disagreements list`);
export const readmeCheck = { claims: readmeNumbersFile.claims, disagreements: readmeNumbersFile.disagreements.length };

const MEMO_PLANS = 'results/memo_plans.txt';
const [plansExplained, plansStatements] = capturedPair(memoPlansText, MEMO_PLANS, /EXPLAIN returned a plan: (\d+) of (\d+)/);
const [plansProfiled, plansProfileTotal] = capturedPair(memoPlansText, MEMO_PLANS, /PROFILE returned a profiled plan: (\d+) of (\d+)/);
const planCompanies = capturedText(memoPlansText, MEMO_PLANS, /^companies: (.+)$/m).split(', ');
export const memoPlans = {
  statements: plansStatements,
  explained: plansExplained,
  profiled: plansProfiled,
  profileTotal: plansProfileTotal,
  companies: planCompanies,
  perCompany: plansStatements / planCompanies.length,
  missingIndex: captured(memoPlansText, MEMO_PLANS, /^notices raised by PROFILE: Missing index (\d+)/m),
};

const SET_ASIDE = 'results/setaside_check.txt';
const [setAsideAgree, setAsideTotal] = capturedPair(setAsideText, SET_ASIDE, /^agreeing: (\d+) of (\d+)$/m);
const [setAsideOffered, setAsideUnblocking] = capturedPair(setAsideText, SET_ASIDE, /^records offered across them: (\d+); records that unblock a company alone: (\d+)$/m);
export const setAside = {
  agree: setAsideAgree,
  total: setAsideTotal,
  offered: setAsideOffered,
  unblocking: setAsideUnblocking,
  untouched: capturedText(setAsideText, SET_ASIDE, /^loaded copy unchanged after every set-aside: (\w+)$/m) === 'true',
};

const CEASED_PARITY = 'results/ceased_chain_parity.txt';
const [ceasedAgree, ceasedTotal] = capturedPair(ceasedParityText, CEASED_PARITY, /^agreeing: (\d+) of (\d+)$/m);
export const ceasedParity = {
  agree: ceasedAgree,
  total: ceasedTotal,
  designated: captured(ceasedParityText, CEASED_PARITY, /^companies with at least one designated party on the CLI: (\d+)$/m),
  hops: captured(ceasedParityText, CEASED_PARITY, /^population: companies within (\d+) hops below/m),
};

const AS_OF = 'results/asof_replay.txt';
const [asOfDates, asOfParties] = capturedPair(asOfText, AS_OF, /^designation dates replayed: (\d+), parties: (\d+)$/m);
const [asOfTodayAgree, asOfTodayAll] = capturedPair(asOfText, AS_OF, /^check: as of \S+, the as-of statement and \S+ agree on the owned-or-controlled set: yes \((\d+) and (\d+) companies\)$/m);
export const asOf = {
  dates: asOfDates,
  parties: asOfParties,
  reached: captured(asOfText, AS_OF, /^companies owned or controlled from the day of a designation, not the day before: (\d+)$/m),
  namedOnTheDay: captured(asOfText, AS_OF, /^ {2}already named by the UK list on the day: (\d+)$/m),
  namedLater: captured(asOfText, AS_OF, /^ {2}named by the UK list later: (\d+)$/m),
  neverNamed: captured(asOfText, AS_OF, /^ {2}never named by the UK list: (\d+),/m),
  endedSince: captured(asOfText, AS_OF, /^ {2}owned or controlled on the day but not today \(stake since ended or sold\): (\d+)$/m),
  todayAgrees: asOfTodayAgree === asOfTodayAll,
  todayCompanies: asOfTodayAll,
};

const SQL = 'results/sql_baseline.txt';
const [sqlRelateBlocked, sqlRelatePossible] = capturedPair(sqlBaselineText, SQL, /^relate: blocked \(lo >= 50\) (\d+), hi >= 50 (\d+);/m);
const [sqlFixtureWrong, sqlFixtureRight] = capturedPair(sqlBaselineText, SQL, /it finds (\d+) blocked parties where the fixpoint finds (\d+)/);
export const sqlBaseline = {
  blocked: sqlRelateBlocked,
  upperBound50: sqlRelatePossible,
  sqlVariants: countedLines(sqlBaselineText, SQL, /^(sqlite|duckdb) .*: blocked \d+, hi >= 50 \d+, same ids as relate: True$/),
  edges: captured(sqlBaselineText, SQL, /^OWNS edges with a share band: (\d+) /m),
  relateMs: captured(sqlBaselineText, SQL, /^engine time alone: relate ([\d.]+) ms;/m),
  sqliteMs: captured(sqlBaselineText, SQL, /^engine time alone: .*; sqlite unrolled ([\d.]+) ms;/m),
  duckdbMs: captured(sqlBaselineText, SQL, /^engine time alone: .*; duckdb unrolled ([\d.]+) ms$/m),
  relateOpenSeconds: captured(sqlBaselineText, SQL, /^from files to answer, one process: relate open \+ statement ([\d.]+) s;/m),
  sqliteLoadSeconds: captured(sqlBaselineText, SQL, /; sqlite load \+ unrolled statement ([\d.]+) s;/),
  duckdbLoadSeconds: captured(sqlBaselineText, SQL, /; duckdb load \+ unrolled statement ([\d.]+) s /),
  rounds: captured(sqlBaselineText, SQL, /unroll a fixed number of rounds into chained CTEs \((\d+) here/),
  fixtureWrong: sqlFixtureWrong,
  fixtureRight: sqlFixtureRight,
  cycleRows: captured(sqlBaselineText, SQL, /was still producing rows when stopped: (\d+) rows/),
};

const MUTATION = 'results/mutation_check.txt';
const [mutationAgree, mutationTotal] = capturedPair(mutationText, MUTATION, /^Relate and the independent walk agree on (\d+) of (\d+) controls and mutants/m);
const [mutationDisagree, mutationExplained] = capturedPair(mutationText, MUTATION, /^of the (\d+) that disagree, (\d+) match exactly when the walk is cut/m);
export const mutation = {
  agree: mutationAgree,
  total: mutationTotal,
  disagree: mutationDisagree,
  explained: mutationExplained,
  unexplained: captured(mutationText, MUTATION, /; unexplained: (\d+)$/m),
  hops: captured(mutationText, MUTATION, /cut to the statement's (\d+) OWNS hops/),
  kinds: captured(mutationText, MUTATION, /5 mutants of each of (\d+) kinds/),
  storesUnchanged: capturedText(mutationText, MUTATION, /^committed stores unchanged [^:]*: (\w+)$/m) === 'True',
};

const CITECHECK = 'results/citecheck.txt';
const citeArm = (arm: string) => {
  const match = citecheckText.match(new RegExp(`^ {2}${arm}, both models: cited (\\d+), resolves (\\d+), says what was claimed (\\d+) \\(([\\d.]+)%\\)`, 'm'));
  if (!match?.[4]) throw new Error(`${CITECHECK} has no headline line for ${arm}`);
  return { cited: Number(match[1]), resolves: Number(match[2]), says: Number(match[3]), pct: `${match[4]}%` };
};
export const citecheck = {
  transcripts: captured(citecheckText, CITECHECK, /the final answer of each of the (\d+) transcripts/),
  graph: citeArm('with LinkMap \\(graph\\)'),
  flat: citeArm('without LinkMap \\(flat\\)'),
};

const CI_GATE = 'results/ci_gate_example.txt';
const [ciBlocked, ciBlockedExit] = capturedPair(ciGateText, CI_GATE, /^summary: blocked or listed ([1-9]\d*),.*; exit (\d+)$/m);
export const ciGate = {
  companies: captured(ciGateText, CI_GATE, /^LinkMap sanctions gate: (\d+) companies from examples\/ci_gate_companies\.csv/m),
  blocked: ciBlocked,
  blockedExit: ciBlockedExit,
  clearExit: captured(ciGateText, CI_GATE, /^summary: blocked or listed 0,.*; exit (\d+)$/m),
};

const RECEIPTS = /^receipts: (results\/receipts\/\S+\/manifest\.json), sha256 \w+; (\d+) files, (\d+) KB/m;
const receiptsMatch = liveSourceText.match(RECEIPTS);
if (!receiptsMatch?.[1] || !receiptsMatch[2] || !receiptsMatch[3]) throw new Error(`${LIVE_SOURCE} has no receipts line`);
export const receipts = { manifest: receiptsMatch[1], files: Number(receiptsMatch[2]), kb: Number(receiptsMatch[3]) };

type AbStoreQuestion = { id: string; regime: string; number: string; answer: string; today: string };
const abStoreChanged: AbStoreQuestion[] = abStoreFile.changed;
if (typeof abStoreFile.verdictQuestions !== 'number' || abStoreFile.verdictQuestions === 0) throw new Error('src/data/ab_store.json has no verdict questions; run web/scripts/build_ab_store_data.mjs');
export const agentAbStore = {
  verdictQuestions: abStoreFile.verdictQuestions,
  changed: abStoreChanged.map((question) => question.id),
  blockedBefore: abStoreChanged.filter((question) => question.answer === 'blocked').map((question) => question.id),
  possibleBefore: abStoreChanged.filter((question) => question.answer === 'possibly blocked').map((question) => question.id),
};

const CONSOLE_GUARD = 'results/console_guard_check.txt';
const [guardFalseAllows, guardWrites] = capturedPair(consoleGuardText, CONSOLE_GUARD, /^console, both guards: false allows (\d+) of (\d+) writes;/m);
const [guardStoreChanged, guardStatements] = capturedPair(consoleGuardText, CONSOLE_GUARD, /^store changed after a console call: (\d+) of (\d+)$/m);
export const consoleGuard = {
  falseAllows: guardFalseAllows,
  writes: guardWrites,
  storeChanged: guardStoreChanged,
  statements: guardStatements,
};

const CONTROL_FLAGS = 'results/opensanctions_control_check.txt';
const controlClass = (name: string): number => captured(controlFlagsText, CONTROL_FLAGS, new RegExp(`^ {2}${name}: (\\d+) `, 'm'));
export const controlFlags = {
  total: captured(controlFlagsText, CONTROL_FLAGS, /^UK companies flagged sanction\.control: (\d+)$/m),
  agrees: controlClass('agrees'),
  possible: controlClass('possible'),
  outside: controlClass('outside'),
  nameOnly: controlClass('name_only'),
  lead: controlClass('lead'),
  gap: controlClass('gap'),
};

const NAME_LEAD = 'results/name_lead_effect.txt';
export const nameRules = {
  nameOnly: captured(nameLeadText, NAME_LEAD, /^UK companies confirmed blocked only through a person matched by name alone, no longer given a verdict: (\d+)$/m),
  nationality: captured(nameLeadText, NAME_LEAD, /^UK companies confirmed blocked only through a person whose nationality and residence differ from the list, no longer given a verdict: (\d+)$/m),
  middleName: captured(nameLeadText, NAME_LEAD, /^UK companies newly confirmed blocked through a middle-name match with an agreeing birth date: (\d+)$/m),
  unnumberedOwners: captured(nameLeadText, NAME_LEAD, /^UK companies newly confirmed blocked through a listed owner filed with no registration number: (\d+)$/m),
};

const BLIND = 'results/blind_check.txt';
const [blindCases, blindVerdicts] = capturedPair(blindText, BLIND, /^cases: (\d+); expected verdicts: (\d+)$/m);
export const blindCheck = {
  cases: blindCases,
  verdicts: blindVerdicts,
  workedExamples: countedLines(blindText, BLIND, /^case blind_\d+: WORKED EXAMPLE/),
  python: captured(blindText, BLIND, /^python disagreements with the sources: (\d+)$/m),
  cypher: captured(blindText, BLIND, /^cypher disagreements with the sources: (\d+)$/m),
  storeWide: captured(blindText, BLIND, /^cypher store-wide disagreements with the sources: (\d+)$/m),
  written: capturedText(blindText, BLIND, /^written by: .*, (\d{4}-\d{2}-\d{2})$/m),
};
