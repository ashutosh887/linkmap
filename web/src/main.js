import { loadStore } from './engine.js';
import { buildMemo, search, normaliseNumber, STATEMENTS, SOURCES, DEPTH } from './memo.js';
import { buildMarkdown, loadStoreInfo } from './memo_markdown.js';
import { drawGraph } from './graph.js';
import examples from './examples.json';
import { ofacView, ukView, describeOfac, describeUk, flagLine, statusOf, OFAC_RULE, OFAC_RULE_URL, UK_RULE, UK_RULE_URL } from './verdicts.js';
import { el, band, pct } from './dom.js';

const params = new URLSearchParams(location.search);
const dataUrl = params.get('data') ?? new URL('linkmap-web.json.gz', document.baseURI).href;
const storage = params.get('store') === 'memory' ? 'memory' : 'opfs';
const storeFileUrl = new URL('linkmap-web.rl', document.baseURI).href;

const banner = document.getElementById('banner');
const form = document.getElementById('search');
const input = document.getElementById('query');
const suggestions = document.getElementById('suggestions');
const exampleBox = document.getElementById('examples');
const memoRoot = document.getElementById('memo');
const diagnostics = { storage, dataUrl };
window.__linkmap = diagnostics;

const formatBytes = (bytes) => `${(bytes / 1048576).toFixed(1)} MB`;
const formatCount = (value) => Number(value).toLocaleString('en-GB');

function renderBanner(stats) {
  const counts = Object.fromEntries(stats.counts.nodes.map((row) => [row.label, row.n]));
  const links = Object.fromEntries(stats.counts.relationships.map((row) => [row.type, row.n]));
  const loadNote = stats.cached
    ? `opened from this browser's OPFS copy in ${(stats.totalMs / 1000).toFixed(1)} s`
    : `loaded in ${(stats.totalMs / 1000).toFixed(1)} s (${stats.backing})`;
  banner.replaceChildren(
    el('div', { class: 'live' },
      el('strong', {}, 'Live. '),
      `Every number below is computed in this browser by the Relate WebAssembly engine, from a store of ${formatCount(counts.Company)} companies, ${formatCount(counts.Person)} people, ${formatCount(links.OWNS)} OWNS and ${formatCount(links.CONTROLS)} CONTROLS relationships; ${loadNote}. The Cypher behind each figure is shown under the memo. No server, no keys, no LLM.`),
    el('div', { class: 'recorded' },
      el('strong', {}, 'Recorded. '),
      'Ownership and register flags come from the Companies House PSC snapshot of 2026-12-01. Sanctions come from the OFAC SDN list (downloaded 1 Dec 2026) and the UK Sanctions List. A company is matched to a list entry by its registration number where the entry carries one, otherwise by name; people are matched by name only and are leads, never identities. The matching is done at build time and is not recomputed here. ',
      'This page holds a capped subset of the full register: ',
      el('a', { href: storeFileUrl }, 'linkmap-web.rl'),
      ' (committed, the same file the CLI and MCP open). The browser build cannot open a .rl file, so the page loads rows exported from it by scripts/export_web_data.py.'));
}

function setBusy(message) {
  banner.replaceChildren(el('div', { class: 'live' }, message));
}

function regimePanel(title, description, rule, ruleUrl, directNote) {
  const status = statusOf(description.headline);
  return el('div', { class: 'regime' },
    el('h3', {}, title),
    el('p', { class: `verdict ${status}` }, description.headline),
    directNote,
    description.blockers.length ? el('ul', { class: 'blockers' }, description.blockers.map((blocker) =>
      el('li', {}, blocker.line, blocker.paths.length ? el('ul', { class: 'paths' }, blocker.paths.map((path) => el('li', {}, path))) : null))) : null,
    el('p', { class: 'note' }, rule, ' ', el('a', { href: ruleUrl }, 'Official text'), '.'));
}

const listingNote = (listings, prefix) => listings.length
  ? el('p', { class: 'direct' }, `${prefix}: ${listings.map((l) => `${l.sdn_name ?? l.uk_name} (${l.exact_id ? 'registration number match' : `${l.method}, ${l.confidence} confidence`})`).join('; ')}.`)
  : null;

function screeningSection(memo) {
  const ofac = ofacView(memo.ofac);
  const uk = ukView(memo.uk);
  const leadNote = memo.owners.some((owner) => owner.listings.length && !owner.listings.some((l) => l.exact_id))
    ? el('p', { class: 'note' }, 'A person named on a list is matched by name only. Treat it as a lead to verify, not a finding.') : null;
  return el('section', { class: 'card' },
    el('h2', {}, 'Sanctions screening: one graph, two regimes'),
    el('p', { class: 'note' }, 'The same ownership graph under the US and the UK test. They can disagree, and each verdict lists its own paths.'),
    el('div', { class: 'regimes' },
      regimePanel('OFAC (US)', describeOfac(ofac), OFAC_RULE, OFAC_RULE_URL, listingNote(memo.directListings, 'Listed directly')),
      regimePanel('UK (OFSI)', describeUk(uk, ofac), UK_RULE, UK_RULE_URL, listingNote(memo.directUkListings, 'Designated directly'))),
    leadNote);
}

function flagsSection(memo) {
  return el('section', { class: 'card' }, el('h2', {}, 'Register flags'),
    el('p', { class: 'note' }, 'Current PSC statements, super-secure records and exemptions on the register for this company.'),
    memo.flags.length ? el('ul', { class: 'flags' }, memo.flags.map((flag) => el('li', {}, flagLine(flag)))) : el('p', {}, 'None.'));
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
  if (!owner) return el('p', { class: 'note' }, 'Click an owner in the graph or the table to list the stakes that sum to its share.');
  const rawLo = owner.chains.reduce((sum, chain) => sum + chain.chain_lo, 0);
  const rawHi = owner.chains.reduce((sum, chain) => sum + chain.chain_hi, 0);
  const capped = rawLo > 100 || rawHi > 100;
  return el('div', {},
    el('h3', {}, `${owner.name}: ${band(owner.lo, owner.hi)}`),
    el('p', { class: 'note' },
      `Each chain multiplies the stakes along it; the chains add up${capped ? ' and are capped at 100%' : ''}. Witness ${owner.witnessK} of ${formatCount(owner.witnessN)} relationships in this store.`),
    el('ol', { class: 'chains' }, owner.chains.map((chain) =>
      el('li', {},
        el('div', {}, chainText(chain)),
        el('div', { class: 'stakes' }, `${chainStakes(chain)} = ${band(chain.chain_lo, chain.chain_hi)}`),
        el('div', { class: 'ids' }, `relationship ids ${chain.rel_ids.join(', ')}`)))),
    el('p', { class: 'sum' }, `Sum${capped ? ' (capped)' : ''}: ${band(owner.lo, owner.hi)}`),
    owner.listings.length ? el('p', { class: 'note' }, 'Matched on the OFAC SDN list: ',
      owner.listings.map((l) => `${l.sdn_name} (${l.exact_id ? 'registration number' : `${l.method}, ${l.confidence} confidence${l.alias_only ? ', alias only' : ''}`})`).join('; ')) : null);
}

function downloadBar(number) {
  const status = el('span', { class: 'note', role: 'status' });
  return el('div', { class: 'download' },
    el('button', { type: 'button', id: 'download-memo', onclick: () => downloadMemo(number, status) }, 'Download screening memo'),
    el('span', { class: 'note' }, 'Markdown: every statement and parameter, the store sha256, the snapshot date and the one command that reruns it.'),
    status);
}

function renderMemo(memo, selection) {
  const selected = memo.owners.find((owner) => owner.ownerId === selection);
  const select = (ownerId) => renderMemo(memo, ownerId === selection ? null : ownerId);
  const graphBox = el('div', { class: 'graph' });
  const title = memo.company?.name ?? memo.number;
  const confirmed = memo.owners.filter((owner) => owner.verdict === 'confirmed').length;
  const possible = memo.owners.filter((owner) => owner.verdict === 'possible').length;
  memoRoot.replaceChildren(
    el('h2', { class: 'company' }, title, el('span', { class: 'number' }, ` ${memo.number}`)),
    el('p', { class: 'note' }, `Screening memo. ${memo.company?.status ?? 'status unknown'}. ${confirmed} owner${confirmed === 1 ? '' : 's'} confirmed at 25% or more, ${possible} possible. Computed in ${memo.totalMs.toFixed(0)} ms, depth cap ${DEPTH} hops.`),
    downloadBar(memo.number),
    screeningSection(memo),
    flagsSection(memo),
    el('section', { class: 'card' }, el('h2', {}, 'Owners (25% rule)'),
      memo.owners.length ? el('table', {},
        el('thead', {}, el('tr', {}, ['Owner', 'Type', 'Effective share', '25% verdict', 'Chains', 'Witness'].map((h) => el('th', {}, h)))),
        el('tbody', {}, memo.owners.map((owner) =>
          el('tr', {
            class: `${owner.ownerId === selection ? 'selected' : ''} ${owner.listings.length ? 'listed' : ''}`,
            tabindex: 0,
            onclick: () => select(owner.ownerId),
            onkeydown: (event) => { if (event.key === 'Enter') select(owner.ownerId); },
          },
          el('td', {}, owner.name, owner.listings.length ? el('span', { class: 'badge' }, owner.listings.some((l) => l.exact_id) ? 'SDN registration match' : 'SDN name lead') : null),
          el('td', {}, owner.type),
          el('td', { class: 'num' }, band(owner.lo, owner.hi)),
          el('td', {}, el('span', { class: `pill ${owner.verdict.replace(' ', '-')}` }, owner.verdict)),
          el('td', { class: 'num' }, owner.chainCount),
          el('td', { class: 'num' }, `${owner.witnessK} of ${formatCount(owner.witnessN)}`))))) : el('p', {}, 'No ultimate owners found in the store.')),
    el('section', { class: 'card' }, el('h2', {}, 'Ownership graph'), graphBox,
      el('div', { class: 'detail' }, ownerDetail(memo, selected))),
    el('section', { class: 'card' }, el('h2', {}, 'Control without ownership'),
      memo.controls.length ? el('ul', {}, memo.controls.map((control) => {
        const flags = [];
        if (control.appoints) flags.push('appoints directors');
        if (control.influence) flags.push('significant influence');
        if (control.voting_lo != null) flags.push(`voting ${band(control.voting_lo, control.voting_hi)}`);
        return el('li', {}, `${control.controller_name ?? control.controller_id}: ${flags.join(', ') || 'control'}`);
      })) : el('p', {}, 'None recorded. These paths are not multiplied and do not count toward a share.')),
    el('section', { class: 'card' }, el('h2', {}, 'Cypher'),
      el('p', { class: 'note' }, 'The text below is read from the repository files named on each line. Parameter: $number.'),
      Object.entries(STATEMENTS).map(([name, text]) =>
        el('details', {},
          el('summary', {}, `${name}  (${SOURCES[name]}, ${memo.timings[name].toFixed(1)} ms)`),
          el('pre', {}, text)))));
  drawGraph(graphBox, memo, selection, select);
}

async function openCompany(number) {
  suggestions.replaceChildren();
  memoRoot.replaceChildren(el('p', { class: 'note' }, `Computing the memo for ${number}…`));
  const started = performance.now();
  const memo = await buildMemo(number);
  diagnostics.lastMemoMs = performance.now() - started;
  diagnostics.lastMemoQueryMs = memo.totalMs;
  if (!memo.company) {
    memoRoot.replaceChildren(el('p', { class: 'note' }, `No company ${number} in this store.`));
    return;
  }
  const first = memo.owners.find((owner) => owner.verdict === 'confirmed') ?? memo.owners[0];
  renderMemo(memo, first?.ownerId ?? null);
  history.replaceState(null, '', `?${new URLSearchParams({ ...Object.fromEntries(params), company: number })}`);
}

async function lookup(text) {
  const trimmed = text.trim();
  if (!trimmed) return;
  const { rows, mode, ms } = await search(trimmed);
  diagnostics.lastSearch = { mode, ms, hits: rows.length };
  const exact = rows.find((row) => row.number === normaliseNumber(trimmed));
  if (exact) return openCompany(exact.number);
  if (rows.length === 0) {
    suggestions.replaceChildren(el('p', { class: 'note' }, 'No match in this subset.'));
    return;
  }
  const how = mode === 'fulltext' ? 'full-text index company_name' : mode === 'contains' ? 'substring match' : 'company number';
  suggestions.replaceChildren(
    el('p', { class: 'note' }, `${rows.length} match${rows.length === 1 ? '' : 'es'} by ${how}${ms != null ? ` in ${ms.toFixed(0)} ms` : ''}.`),
    el('ul', { class: 'suggest' }, rows.map((row) =>
      el('li', {}, el('button', { type: 'button', onclick: () => openCompany(row.number) },
        `${row.name ?? '(unnamed)'} `, el('span', { class: 'number' }, row.number), row.has_owners === false ? ' no owners recorded' : '')))));
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  lookup(input.value).catch(showError);
});

function showError(error) {
  memoRoot.replaceChildren(el('p', { class: 'verdict blocked' }, `Error: ${error.message}`));
}

function renderExamples() {
  exampleBox.replaceChildren(...examples.map((example) =>
    el('button', { type: 'button', class: 'chip', onclick: () => {
      input.value = example.number;
      openCompany(example.number).catch(showError);
    } }, example.label)));
}

async function start() {
  setBusy('Loading the Relate engine and the graph…');
  const info = await loadStoreInfo();
  document.getElementById('subset-notice').textContent =
    `This page runs a subset, ${formatCount(info.companies_in_subset)} of ${formatCount(info.companies_in_full_store)} companies; any company works through the CLI and MCP.`;
  const stats = await loadStore(dataUrl, storage, (message) => setBusy(`Loading the graph into the browser: ${message}`), info.sha256);
  diagnostics.load = stats;
  renderBanner(stats);
  renderExamples();
  input.disabled = false;
  form.querySelector('button').disabled = false;
  const company = params.get('company');
  if (company) {
    input.value = company;
    await openCompany(normaliseNumber(company));
  } else {
    memoRoot.replaceChildren(el('p', { class: 'note' }, 'Pick an example above, enter a company number, or type part of a name.'));
  }
  diagnostics.ready = true;
}

start().catch((error) => {
  diagnostics.error = error.message;
  showError(error);
});
