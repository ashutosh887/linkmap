import { caseStudies, heroChain } from './cases';
import { DEMO_COMPANY } from './demo';
import { band } from '../lib/format';
import {
  agentAb, agentAbStore, asOf, ceasedParity, ciGate, citecheck, consoleGuard, controlFlags, footprint, forecast, interactionLive, liveParity, liveSource, liveTiming, mcpQuestions, memoPlans,
  formatInteger, mutation, nameRules, of, ofac50, readmeCheck, receipts, regimes, setAside, sqlBaseline, upstream, whatIf,
} from './measured';

const coldSeconds = (liveTiming.coldMs / 1000).toFixed(1);
const demoVia = heroChain.links.length > 1 ? ', and neither is the company that owns it' : '';
const demoHolds = heroChain.links.length > 1 ? 'of the parent' : 'of it';

export type Evidence =
  | { kind: 'file'; file: string }
  | { kind: 'page'; to: string; label: string }
  | { kind: 'command'; command: string };

export interface JudgeClaim {
  text: string;
  evidence: Evidence;
}

export interface RubricLine {
  id: string;
  criterion: string;
  points: number;
  claims: JudgeClaim[];
  run: string;
}

export interface WalkStep {
  start: string;
  seconds: number;
  title: string;
  body: string;
  evidence: Evidence;
}

export { DEMO_COMPANY };
const memo = `/screen/${DEMO_COMPANY}`;

export const rubric: RubricLine[] = [
  {
    id: 'relate',
    criterion: 'Relate and connected context',
    points: 30,
    claims: [
      { text: `${footprint.used} of ${footprint.total} Relate feature families used, each with the file and line that uses it.`, evidence: { kind: 'file', file: 'results/relate_footprint.txt' } },
      { text: `${upstream.filed} issues filed against Relate itself: ${upstream.merged} fixed on main by the maintainers, ${upstream.posted} with our fix as a tested diff.`, evidence: { kind: 'file', file: 'results/relate_upstream.txt' } },
      { text: `An agent on relate serve --mcp --read-only --safe answers ${mcpQuestions} analyst questions in its own Cypher, and Relate refuses its write and its unbounded read.`, evidence: { kind: 'file', file: 'results/mcp_transcript.txt' } },
      { text: `Relate's own EXPLAIN and PROFILE for every memo statement, live in the page: Profile every memo statement shows rows, engine time, DB hits and Relate's notices. A check returned a plan for ${memoPlans.explained} of ${memoPlans.statements}.`, evidence: { kind: 'page', to: `${memo}#cypher`, label: 'The queries behind a memo' } },
      { text: `The memo console runs any Cypher read-only: it asks Relate's EXPLAIN for the plan and refuses a write operator. ${consoleGuard.falseAllows} of ${consoleGuard.writes} writes got through, and the tab's store changed after ${consoleGuard.storeChanged} of ${consoleGuard.statements} statements.`, evidence: { kind: 'file', file: 'results/console_guard_check.txt' } },
      { text: 'Each Relate surface the memo uses, with the Cypher behind it and how to open the store in Neo4j or an agent.', evidence: { kind: 'page', to: '/how-it-works', label: 'How it works' } },
    ],
    run: 'relate --database ./linkmap.rl --read-only "MATCH (c:Company) RETURN count(c) AS companies"',
  },
  {
    id: 'functionality',
    criterion: 'Functionality',
    points: 25,
    claims: [
      { text: 'A screening memo in the browser with nothing to install: owners through chains and the OFAC, UK and EU verdicts.', evidence: { kind: 'page', to: memo, label: `Memo ${DEMO_COMPANY}` } },
      { text: `The page and the command line give identical memos for ${liveParity.random.matched} of ${liveParity.random.total} randomly sampled companies.`, evidence: { kind: 'file', file: 'results/web_api_parity.txt' } },
      { text: `${interactionLive.passed} of ${interactionLive.total} browser checks pass on the live site, at 390 and 1280 pixels wide.`, evidence: { kind: 'file', file: 'results/web_interaction_check_live.txt' } },
      { text: `Set any record behind a block aside and the verdict is recomputed in the tab. For ${setAside.agree} of ${setAside.total} blocked companies the records that unblock it match the support set.`, evidence: { kind: 'page', to: `${memo}#set-aside`, label: 'Set a record aside' } },
      { text: `Owners on the designation date: page equals CLI for ${of({ matched: ceasedParity.agree, total: ceasedParity.total })} companies whose chain crosses an ended stake.`, evidence: { kind: 'file', file: 'results/ceased_chain_parity.txt' } },
      { text: 'A list of company numbers screened at once, with nothing uploaded.', evidence: { kind: 'page', to: '/portfolio', label: 'Portfolio' } },
    ],
    run: `./setup.sh ${DEMO_COMPANY}`,
  },
  {
    id: 'usefulness',
    criterion: 'Usefulness',
    points: 20,
    claims: [
      { text: `${ofac50.confirmed} UK companies are blocked under the OFAC 50% rule. ${ofac50.unlisted} of them are on no list, so a list lookup finds ${ofac50.listed}.`, evidence: { kind: 'file', file: 'results/ofac50_counts.txt' } },
      { text: `On ${agentAb.questions} frozen questions, DeepSeek V3.2 answered ${agentAb.graph} right with LinkMap's graph tools and ${agentAb.flat} without them, in a paired test. The transcripts are from the 3 Dec store: ${agentAbStore.changed.length} of its ${agentAbStore.verdictQuestions} verdict questions have a different answer today.`, evidence: { kind: 'file', file: 'results/agent_ab_stats.txt' } },
      { text: `With no model call, ${citecheck.graph.says} of the ${citecheck.graph.cited} records the graph-arm answers cite say what the answer claims (${citecheck.graph.pct}); ${citecheck.flat.says} of ${citecheck.flat.cited} without LinkMap.`, evidence: { kind: 'file', file: 'results/citecheck.txt' } },
      { text: `On the day the UK designated a party, ${formatInteger(asOf.reached)} companies became owned or controlled through it, and the UK list named ${asOf.namedOnTheDay} of them. Chelsea FC: owned or controlled on 10 March 2022, not the day before, not today.`, evidence: { kind: 'page', to: '/screen/01965149#as-of', label: 'Chelsea FC on a past date' } },
      { text: `OpenSanctions tags ${controlFlags.total} UK companies as controlled by a sanctioned party, at any stake. LinkMap agrees on ${controlFlags.agrees}; ${controlFlags.outside} rest on owners on none of the OFAC, UK, EU or UN lists, and ${controlFlags.nameOnly} on a name the list's own birth date contradicts or cannot confirm. A flag is a lead; LinkMap gives the verdict.`, evidence: { kind: 'file', file: 'results/opensanctions_control_check.txt' } },
      { text: `The same comparison found companies LinkMap missed: a register name that is the first and last name of a longer listed name, with the list's birth date agreeing. Matching those added ${nameRules.middleName} blocked companies, Nord Gold and Basic Element UK among them.`, evidence: { kind: 'file', file: 'results/name_lead_effect.txt' } },
      { text: `A CI gate: scripts/ci_gate.py exits ${ciGate.blockedExit} when a company on a counterparty list is blocked, and examples/ci-gate.yml fails the pull request.`, evidence: { kind: 'file', file: 'examples/ci-gate.yml' } },
      { text: `${caseStudies.length} real companies where a list lookup or a register page gives the wrong answer, each with its memo.`, evidence: { kind: 'page', to: '/cases', label: 'Cases' } },
    ],
    run: 'python3 scripts/agent_ab_stats.py',
  },
  {
    id: 'docs',
    criterion: 'Documentation and reproducibility',
    points: 15,
    claims: [
      { text: `CI reads ${readmeCheck.claims} README claims against results/ on every push: ${readmeCheck.disagreements} disagreements.`, evidence: { kind: 'file', file: 'results/readme_numbers.json' } },
      { text: 'Every number on the site with the script that prints it and its committed output.', evidence: { kind: 'page', to: '/results', label: 'Results' } },
      { text: 'A fresh clone prints a memo with one command.', evidence: { kind: 'file', file: 'results/fresh_clone.txt' } },
      { text: `On ${liveSource.checked}, ${liveSource.matching} of ${liveSource.hops} ownership hops behind the ${liveSource.companies} OFAC-blocked companies still matched the live Companies House register, and ${liveSource.intact} of ${liveSource.companies} chains were intact. The ${receipts.files} pages and list rows compared are committed as receipts.`, evidence: { kind: 'file', file: receipts.manifest } },
      { text: `A mutation test: Relate and a plain Python walk agree on ${of({ matched: mutation.agree, total: mutation.total })} altered sets of ownership records, and every other one is deeper than the statement's ${mutation.hops} hops.`, evidence: { kind: 'file', file: 'results/mutation_check.txt' } },
      { text: `The same OFAC 50% walk in SQLite and DuckDB finds the same ${sqlBaseline.blocked} blocked companies; SQLite is faster once loaded (${sqlBaseline.sqliteMs} ms against ${sqlBaseline.relateMs} ms), and the file lists where SQL needs help.`, evidence: { kind: 'file', file: 'results/sql_baseline.txt' } },
    ],
    run: 'python3 scripts/readme_numbers.py',
  },
  {
    id: 'creativity',
    criterion: 'Creativity',
    points: 10,
    claims: [
      { text: `The OFAC, UK and EU rules disagree on ${regimes.disagree} of the ${regimes.companies} UK companies with a verdict under any of them.`, evidence: { kind: 'file', file: 'results/four_regime_counts.txt' } },
      { text: `What one new designation would reach, each run as a Relate transaction and rolled back. The transaction matches the ranking for ${whatIf.agree} of ${whatIf.total} top parties.`, evidence: { kind: 'file', file: 'results/what_if_check.txt' } },
      { text: `On ${forecast.frozen} LinkMap froze, and timestamped in Bitcoin, the ${forecast.total} companies it finds blocked, or owned or controlled, while no OFAC, UK or EU list names them. A list has named ${forecast.hits} of them so far.`, evidence: { kind: 'file', file: 'results/forecast_score.txt' } },
    ],
    run: 'python3 scripts/what_if.py 07343707',
  },
];

export const walkthrough: WalkStep[] = [
  {
    start: '0:00',
    seconds: 10,
    title: 'Open a blocked memo',
    body: `${heroChain.name} is on no list${demoVia}. The summary gives the OFAC, UK and EU verdicts. The memo opened in ${coldSeconds} s on a cold load of the live site.`,
    evidence: { kind: 'page', to: memo, label: `Memo ${DEMO_COMPANY}` },
  },
  {
    start: '0:10',
    seconds: 15,
    title: 'Read the chain',
    body: `${heroChain.owner} holds ${band(heroChain.links[0]?.lo ?? 0, heroChain.links[0]?.hi ?? 0)} ${demoHolds}, and the ${heroChain.matchedBy} match ${heroChain.entry}. Select the owner in the graph to see the band on each hop of its chain.`,
    evidence: { kind: 'page', to: `${memo}#graph`, label: 'The ownership graph' },
  },
  {
    start: '0:25',
    seconds: 10,
    title: 'See what the block rests on',
    body: 'Under the verdict: how many register records the block rests on, which of them would unblock it if removed alone, and the date its chain was checked against the live register. Further down, set any one aside and watch the verdict recomputed.',
    evidence: { kind: 'page', to: `${memo}#set-aside`, label: 'Set a record aside' },
  },
  {
    start: '0:35',
    seconds: 15,
    title: 'Run its Cypher in the page console',
    body: "Open the console, keep ofac_50 selected and press Run. The statement runs read-only on the graph loaded in your tab, and the rows match the verdict above. Profile shows Relate's own plan for it.",
    evidence: { kind: 'page', to: `${memo}#run-cypher`, label: 'The console' },
  },
  {
    start: '0:50',
    seconds: 10,
    title: 'Open the results',
    body: 'Every number LinkMap claims, with the script that prints it and the committed output file. The copy button gives the command that re-runs it.',
    evidence: { kind: 'page', to: '/results', label: 'Results' },
  },
];
