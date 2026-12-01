import '@fontsource-variable/newsreader/wght.css';
import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import { loadStore } from './engine.js';
import { buildMemo, search, normaliseNumber, STATEMENTS, SOURCES, DEPTH } from './memo.js';
import { buildMarkdown, loadStoreInfo } from './memo_markdown.js';
import { drawGraph } from './graph.js';
import examples from './examples.json';
import { ofacView, ukView, describeOfac, describeUk, flagLine, flagValues, OFAC_RULE, OFAC_RULE_URL, UK_RULE, UK_RULE_URL } from './verdicts.js';
import { el, band, pct } from './dom.js';

const params = new URLSearchParams(location.search);
const dataUrl = params.get('data') ?? new URL('linkmap-web.json.gz', document.baseURI).href;
const storage = params.get('store') === 'memory' ? 'memory' : 'opfs';
const storeFileUrl = new URL('linkmap-web.rl', document.baseURI).href;

const form = document.getElementById('search');
const input = document.getElementById('query');
const suggestions = document.getElementById('suggestions');
const exampleBox = document.getElementById('examples');
const memoRoot = document.getElementById('memo');
const loadBox = document.getElementById('load');
const progress = document.getElementById('progress');
const progressFill = document.getElementById('progress-fill');
const loadText = document.getElementById('load-text');
const provenance = document.getElementById('provenance');
const diagnostics = { storage, dataUrl };
window.__linkmap = diagnostics;

const formatCount = (value) => Number(value).toLocaleString('en-GB');

let resolveReady;
const whenReady = new Promise((resolve) => { resolveReady = resolve; });
let latestRequest = 0;

function setProgress(fraction) {
  const percent = Math.round(Math.min(Math.max(fraction, 0), 1) * 100);
  progressFill.style.transform = `scaleX(${percent / 100})`;
  progress.setAttribute('aria-valuenow', String(percent));
}

function renderProvenance(stats) {
  const counts = Object.fromEntries(stats.counts.nodes.map((row) => [row.label, row.n]));
  const links = Object.fromEntries(stats.counts.relationships.map((row) => [row.type, row.n]));
  const loadNote = stats.cached
    ? `opened from this browser's OPFS copy in ${(stats.totalMs / 1000).toFixed(1)} s`
    : `loaded in ${(stats.totalMs / 1000).toFixed(1)} s (${stats.backing})`;
  document.getElementById('provenance-body').replaceChildren(
    el('p', {},
      el('strong', {}, 'Live. '),
      `Every number on the page is computed in this browser by the Relate WebAssembly engine, from a store of ${formatCount(counts.Company)} companies, ${formatCount(counts.Person)} people, ${formatCount(links.OWNS)} OWNS and ${formatCount(links.CONTROLS)} CONTROLS relationships; ${loadNote}. The Cypher behind each figure is shown under the memo. No server, no keys, no LLM.`),
    el('p', {},
      el('strong', {}, 'Recorded. '),
      'Ownership and register flags come from the Companies House PSC snapshot of 2026-12-01. Sanctions come from the OFAC SDN list (downloaded 1 Dec 2026) and the UK Sanctions List. A company is matched to a list entry by its registration number where the entry carries one, otherwise by name; people are matched by name only and are leads, never identities. The matching is done at build time and is not recomputed here. ',
      'This page holds a capped subset of the full register: ',
      el('a', { href: storeFileUrl }, 'linkmap-web.rl'),
      ' (committed, the same file the CLI and MCP open). The browser build cannot open a .rl file, so the page loads rows exported from it by scripts/export_web_data.py.'));
  provenance.hidden = false;
}

const OFAC_WORDS = { blocked: 'Blocked', 'possibly blocked': 'Possibly blocked' };
const UK_WORDS = { 'owned or controlled': 'Owned or controlled', 'possibly owned': 'Possibly owned' };

function rulingWord(regime, view, listedDirectly) {
  if (regime === 'ofac') return view ? OFAC_WORDS[view.verdict] : listedDirectly ? 'Listed directly' : 'Not blocked';
  return view ? UK_WORDS[view.verdict] : listedDirectly ? 'Designated directly' : 'Not owned or controlled';
}

function regimePanel(regime, title, subtitle, word, description, rule, ruleUrl, directNote) {
  const status = description.status;
  return el('div', { class: `regime ${regime}`, 'data-values': JSON.stringify(description.values) },
    el('h4', { class: 'regime-name' }, title, el('span', { class: 'regime-sub' }, subtitle)),
    el('p', { class: `ruling-word ${status}` }, word),
    el('p', { class: `verdict ${status}` }, description.headline),
    directNote,
    description.blockers.length ? el('ul', { class: 'blockers' }, description.blockers.map((blocker) =>
      el('li', { 'data-values': JSON.stringify(blocker.values) }, blocker.line, blocker.paths.length ? el('ul', { class: 'paths' }, blocker.paths.map((path) => el('li', {}, path))) : null))) : null,
    el('details', { class: 'rule' },
      el('summary', {}, 'The rule'),
      el('p', {}, rule, ' ', el('a', { href: ruleUrl }, 'Official text'), '.')));
}

const listingNote = (listings, prefix) => listings.length
  ? el('p', { class: 'direct' }, `${prefix}: ${listings.map((l) => `${l.sdn_name ?? l.uk_name} (${l.exact_id ? 'registration number match' : `${l.method}, ${l.confidence} confidence`})`).join('; ')}.`)
  : null;

function rulingSection(memo) {
  const ofac = ofacView(memo.ofac);
  const uk = ukView(memo.uk);
  const ofacText = describeOfac(ofac, memo.directListings.length > 0);
  const ukText = describeUk(uk, ofac, memo.directUkListings.length > 0);
  const ofacStatus = ofacText.status;
  const ukStatus = ukText.status;
  const summary = ofacStatus === 'ok' && ukStatus === 'ok' ? 'Neither law finds a listed owner'
    : ofacStatus === ukStatus ? 'Both laws reach the same answer' : 'The two laws disagree';
  const leadNote = memo.owners.some((owner) => owner.listings.length && !owner.listings.some((l) => l.exact_id))
    ? el('p', { class: 'note' }, 'A person named on a list is matched by name only. Treat it as a lead to verify, not a finding.') : null;
  return el('section', { class: 'ruling', 'aria-labelledby': 'ruling-title' },
    el('h3', { id: 'ruling-title', class: 'ruling-title' }, summary),
    el('p', { class: 'note' }, 'Sanctions screening: one graph, two regimes. The same ownership graph under the US and the UK test. They can disagree, and each verdict lists its own paths.'),
    el('div', { class: 'regimes' },
      regimePanel('ofac', 'OFAC', 'United States, 50 Percent Rule', rulingWord('ofac', ofac, memo.directListings.length > 0), ofacText, OFAC_RULE, OFAC_RULE_URL, listingNote(memo.directListings, 'Listed directly')),
      regimePanel('uk', 'UK', 'OFSI, owned or controlled', rulingWord('uk', uk, memo.directUkListings.length > 0), ukText, UK_RULE, UK_RULE_URL, listingNote(memo.directUkListings, 'Designated directly'))),
    leadNote);
}

function flagsSection(memo) {
  return el('section', { class: 'block' }, el('h3', {}, 'Register flags'),
    el('p', { class: 'note' }, 'Current PSC statements, super-secure records and exemptions on the register for this company.'),
    memo.flags.length ? el('ul', { class: 'flags' }, memo.flags.map((flag) => el('li', { 'data-values': JSON.stringify(flagValues(flag)) }, flagLine(flag)))) : el('p', {}, 'None.'));
}

async function downloadMemo(number, status) {
  try {
    const markdown = buildMarkdown(number, await loadStoreInfo());
    const link = el('a', {
      href: URL.createObjectURL(new Blob([markdown], { type: 'text/markdown' })),
      download: `linkmap-memo-${number}.md`,
    });
    document.body.append(link);
    link.click();
    link.remove();
    diagnostics.lastMarkdown = markdown;
    status.textContent = `Saved linkmap-memo-${number}.md`;
  } catch (error) {
    status.textContent = `Download failed: ${error.message}`;
  }
}

function chainText(chain) {
  return chain.path.join(' → ');
}

function chainStakes(chain) {
  return chain.lo_stakes.map((lo, index) => band(lo, chain.hi_stakes[index])).join(' × ');
}

function ownerDetail(memo, owner) {
  if (!owner) return el('p', { class: 'note' }, 'Select an owner in the graph or the table to list the stakes that sum to its share.');
  const rawLo = owner.chains.reduce((sum, chain) => sum + chain.chain_lo, 0);
  const rawHi = owner.chains.reduce((sum, chain) => sum + chain.chain_hi, 0);
  const capped = rawLo > 100 || rawHi > 100;
  return el('div', { class: 'owner-detail' },
    el('h4', {}, `${owner.name}: `, el('span', { class: 'num' }, band(owner.lo, owner.hi))),
    el('p', { class: 'note' },
      `Each chain multiplies the stakes along it; the chains add up${capped ? ' and are capped at 100%' : ''}. The answer rests on ${owner.witnessK} of the ${formatCount(owner.witnessN)} ownership links in this store; the witness statement under Cypher returns their ids.`),
    el('ol', { class: 'chains' }, owner.chains.map((chain) =>
      el('li', {},
        el('div', {}, chainText(chain)),
        el('div', { class: 'stakes' }, `${chainStakes(chain)} = ${band(chain.chain_lo, chain.chain_hi)}`)))),
    el('p', { class: 'sum' }, `Sum${capped ? ' (capped)' : ''}: ${band(owner.lo, owner.hi)}`),
    owner.listings.length ? el('p', { class: 'note' }, 'Matched on the OFAC SDN list: ',
      owner.listings.map((l) => `${l.sdn_name} (${l.exact_id ? 'registration number' : `${l.method}, ${l.confidence} confidence${l.alias_only ? ', alias only' : ''}`})`).join('; ')) : null);
}

function downloadBar(number) {
  const status = el('span', { class: 'download-status', role: 'status' });
  return el('section', { class: 'block download' },
    el('h3', {}, 'Take the memo with you'),
    el('p', { class: 'note' }, 'Markdown: every statement and parameter, the store sha256, the snapshot date and the one command that reruns it.'),
    el('div', { class: 'download-row' },
      el('button', { type: 'button', id: 'download-memo', onclick: () => downloadMemo(number, status) }, 'Download screening memo'),
      status));
}

function graphMarks(memo) {
  const marks = new Map();
  const add = (key, tag) => marks.set(key, [...(marks.get(key) ?? []), tag]);
  for (const blocker of memo.ofac?.blockers ?? []) add(blocker.name, 'OFAC');
  for (const blocker of memo.uk?.blockers ?? []) add(blocker.name, 'UK');
  for (const owner of memo.owners) if (owner.listings.length && !(marks.get(owner.name) ?? []).includes('OFAC')) add(owner.name, 'OFAC');
  if (memo.directListings.length) add(memo.company?.name, 'OFAC');
  if (memo.directUkListings.length) add(memo.company?.name, 'UK');
  return marks;
}

const verdictClass = (verdict) => verdict.replace(/\s+/g, '-');

function ownersSection(memo, selection, select) {
  const headings = ['Owner', 'Type', 'Effective share', '25% verdict', 'Chains', 'Witness'];
  return el('section', { class: 'block' }, el('h3', {}, 'Owners at the 25% threshold'),
    memo.owners.length ? el('table', { class: 'owners' },
      el('thead', {}, el('tr', {}, headings.map((h, index) => el('th', { class: index >= 2 && index !== 3 ? 'num' : '' }, h)))),
      el('tbody', {}, memo.owners.map((owner) =>
        el('tr', {
          class: `${owner.ownerId === selection ? 'selected' : ''} ${owner.listings.length ? 'listed' : ''}`,
          tabindex: 0,
          'aria-selected': owner.ownerId === selection ? 'true' : 'false',
          onclick: () => select(owner.ownerId),
          onkeydown: (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(owner.ownerId); } },
        },
        el('td', { class: 'owner-name', 'data-label': headings[0] }, owner.name, owner.listings.length ? el('span', { class: 'badge' }, owner.listings.some((l) => l.exact_id) ? 'SDN registration match' : 'SDN name lead') : null),
        el('td', { 'data-label': headings[1] }, owner.type),
        el('td', { class: 'num', 'data-label': headings[2] }, band(owner.lo, owner.hi)),
        el('td', { 'data-label': headings[3] }, el('span', { class: `pill ${verdictClass(owner.verdict)}` }, owner.verdict)),
        el('td', { class: 'num', 'data-label': headings[4] }, owner.chainCount),
        el('td', { class: 'num', 'data-label': headings[5] }, `${owner.witnessK} of ${formatCount(owner.witnessN)}`))))) : el('p', {}, 'No ultimate owners found in the store.'));
}

function renderMemo(memo, selection, { reveal = false } = {}) {
  const selected = memo.owners.find((owner) => owner.ownerId === selection);
  const select = (ownerId) => renderMemo(memo, ownerId === selection ? null : ownerId);
  const graphBox = el('div', { class: 'graph', tabindex: -1 });
  const named = Boolean(memo.company?.name);
  const title = named ? memo.company.name : `Company ${memo.number}`;
  const registerUrl = `https://find-and-update.company-information.service.gov.uk/company/${encodeURIComponent(memo.number)}`;
  const companyStatus = memo.company?.status ? `${memo.company.status}. ` : '';
  const confirmed = memo.owners.filter((owner) => owner.verdict === 'confirmed').length;
  const possible = memo.owners.filter((owner) => owner.verdict === 'possible').length;
  const scroll = window.scrollY;
  if (reveal) {
    memoRoot.classList.remove('reveal');
    void memoRoot.offsetWidth;
    memoRoot.classList.add('reveal');
  }
  memoRoot.replaceChildren(
    el('header', { class: 'memo-head' },
      el('h2', { class: 'company' }, title, el('span', { class: 'number' }, memo.number)),
      named ? null : el('p', { class: 'note unnamed' }, 'Name not in the 1 Dec snapshot; ', el('a', { href: registerUrl }, 'see Companies House'), '.'),
      el('p', { class: 'status-line' }, `Screening memo. ${companyStatus}${confirmed} owner${confirmed === 1 ? '' : 's'} confirmed at 25% or more, ${possible} possible. Computed in ${memo.totalMs.toFixed(0)} ms, depth cap ${DEPTH} hops.`)),
    rulingSection(memo),
    el('section', { class: 'block graph-block' }, el('h3', {}, 'Ownership graph'),
      el('p', { class: 'note' }, 'Percentages are the stake along each link. Select an owner to trace the chains behind its share.'),
      el('p', { class: 'note graph-hint' }, 'On a narrow screen, scroll the graph sideways.'),
      el('div', { class: 'graph-frame' }, graphBox),
      el('div', { class: 'detail' }, ownerDetail(memo, selected))),
    ownersSection(memo, selection, select),
    flagsSection(memo),
    el('section', { class: 'block' }, el('h3', {}, 'Control without ownership'),
      memo.controls.length ? el('ul', { class: 'controls' }, memo.controls.map((control) => {
        const flags = [];
        if (control.appoints) flags.push('appoints directors');
        if (control.influence) flags.push('significant influence');
        if (control.voting_lo != null) flags.push(`voting ${band(control.voting_lo, control.voting_hi)}`);
        return el('li', {}, `${control.controller_name ?? control.controller_id}: ${flags.join(', ') || 'control'}`);
      })) : el('p', {}, 'None recorded. These paths are not multiplied and do not count toward a share.')),
    downloadBar(memo.number),
    el('section', { class: 'block cypher' },
      el('details', { class: 'cypher-all' },
        el('summary', {}, 'Cypher behind every figure'),
        el('p', { class: 'note' }, 'The text below is read from the repository files named on each line. Parameter: $number.'),
        Object.entries(STATEMENTS).map(([name, text]) =>
          el('details', {},
            el('summary', {}, `${name}  (${SOURCES[name]}, ${memo.timings[name].toFixed(1)} ms)`),
            el('pre', {}, text))))));
  drawGraph(graphBox, memo, selection, select, graphMarks(memo));
  if (!reveal) window.scrollTo(0, scroll);
}

function queuedNotice(text) {
  memoRoot.classList.remove('reveal');
  memoRoot.replaceChildren(el('p', { class: 'pending', role: 'status' }, text));
}

async function openCompany(number) {
  const request = ++latestRequest;
  suggestions.replaceChildren();
  if (!diagnostics.ready) queuedNotice(`Queued: ${number} will run as soon as the graph has loaded.`);
  await whenReady;
  if (request !== latestRequest) return;
  queuedNotice(`Computing the memo for ${number}.`);
  const started = performance.now();
  const memo = await buildMemo(number);
  if (request !== latestRequest) return;
  diagnostics.lastMemoMs = performance.now() - started;
  diagnostics.lastMemoQueryMs = memo.totalMs;
  if (!memo.company) {
    queuedNotice(`No company ${number} in this store.`);
    return;
  }
  const first = memo.owners.find((owner) => owner.verdict === 'confirmed') ?? memo.owners[0];
  renderMemo(memo, first?.ownerId ?? null, { reveal: true });
  history.replaceState(null, '', `?${new URLSearchParams({ ...Object.fromEntries(params), company: number })}`);
  memoRoot.focus({ preventScroll: true });
  memoRoot.scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'start' });
}

async function lookup(text) {
  const trimmed = text.trim();
  if (!trimmed) return;
  const request = ++latestRequest;
  if (!diagnostics.ready) {
    suggestions.replaceChildren();
    queuedNotice(`Queued: "${trimmed}" will run as soon as the graph has loaded.`);
  }
  await whenReady;
  if (request !== latestRequest) return;
  const { rows, mode, ms } = await search(trimmed);
  if (request !== latestRequest) return;
  diagnostics.lastSearch = { mode, ms, hits: rows.length };
  const exact = rows.find((row) => row.number === normaliseNumber(trimmed));
  if (exact) return openCompany(exact.number);
  memoRoot.replaceChildren();
  if (rows.length === 0) {
    suggestions.replaceChildren(el('p', { class: 'note' }, 'No match in this subset.'));
    return;
  }
  suggestions.replaceChildren(
    el('p', { class: 'suggest-head' }, `${rows.length} match${rows.length === 1 ? '' : 'es'} for "${trimmed}". Pick one to screen.`),
    el('ul', { class: 'suggest' }, rows.map((row) =>
      el('li', {}, el('button', { type: 'button', onclick: () => openCompany(row.number).catch(showError) },
        el('span', { class: 'suggest-name' }, row.name ?? `Company ${row.number}`),
        el('span', { class: 'number' }, row.number),
        row.has_owners === false ? el('span', { class: 'suggest-flag' }, 'no owners recorded') : null)))));
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  lookup(input.value).catch(showError);
});

function showError(error) {
  memoRoot.replaceChildren(el('p', { class: 'pending error', role: 'alert' }, `Error: ${error.message}`));
}

function renderExamples() {
  exampleBox.replaceChildren(...examples.map((example) =>
    el('button', { type: 'button', class: 'chip', onclick: () => {
      input.value = example.number;
      openCompany(example.number).catch(showError);
    } },
    el('span', { class: 'chip-label' }, example.label),
    el('span', { class: 'chip-name' }, example.name))));
}

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

async function start() {
  renderExamples();
  const info = await loadStoreInfo();
  document.getElementById('subset-notice').textContent =
    `This page runs a subset, ${formatCount(info.companies_in_subset)} of ${formatCount(info.companies_in_full_store)} companies; any company works through the CLI and MCP.`;
  loadText.textContent = `Loading ${formatCount(info.companies_in_subset)} companies into your browser. First visit takes about 8 s, repeat visits about 3 s.`;
  const stats = await loadStore(dataUrl, storage, (message) => setProgress(message.fraction), info.sha256);
  diagnostics.load = stats;
  setProgress(1);
  renderProvenance(stats);
  const owns = stats.counts.relationships.find((row) => row.type === 'OWNS')?.n ?? 0;
  loadText.textContent = `Ready. ${formatCount(info.companies_in_subset)} companies and ${formatCount(owns)} ownership links are in this browser, loaded in ${(stats.totalMs / 1000).toFixed(1)} s.`;
  loadBox.classList.add('done');
  diagnostics.ready = true;
  resolveReady();
  const company = params.get('company');
  if (company && !latestRequest) {
    input.value = company;
    await openCompany(normaliseNumber(company));
  }
}

start().catch((error) => {
  diagnostics.error = error.message;
  showError(error);
});
