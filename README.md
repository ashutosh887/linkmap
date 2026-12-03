# LinkMap

Type a UK company and get a screening memo: who owns it through chains of other companies, and whether the US or UK sanctions rules treat it as blocked. Every line is a Cypher statement over one Relate file in this repo.

Not legal advice. A lead list for a compliance analyst, every line re-runnable.

## Try it in 30 seconds

- **Browser, nothing to install:** open https://trylinkmap.vercel.app/screen/01544410. It shows the owner on the day of a UK designation and the day its stake ended.
- **Two laws, one graph:** https://trylinkmap.vercel.app/screen/02873779. OFAC says blocked. The UK test says not owned or controlled.
- **Command line,** with [Relate](https://relatedb.ai/docs/get-started/install) installed:

```
git clone git@github.com:ashutosh887/linkmap.git
cd linkmap
./setup.sh 01544410
```

`setup.sh` checks `relate` and `python3`, opens `linkmap.rl` read-only, then prints the company count and the memo for that number.

[![The live screening memo for ROBINBEST LIMITED (02873779): OFAC blocked, UK not owned or controlled](assets/readme/linkmap-memo-02873779.png)](https://trylinkmap.vercel.app/screen/02873779)

*Robinbest Limited (02873779) on the live site. Blocked under the OFAC 50 Percent Rule, not owned or controlled under the UK test, from the same graph.*

## Use case

A bank, a lawyer or a journalist has to know who stands behind a UK company. The Companies House page shows the direct owners. Often the only owner shown is another company, and the chain above it has to be followed by hand. Two sanctions rules make this matter.

- **The 25% rule (FATF, and the UK PSC regime).** Beneficial ownership starts at 25%. A person who holds 50% of a company that holds 50% of the target owns 25% of the target, and the target's register page does not show that person. [FATF guidance](https://www.fatf-gafi.org/en/publications/Fatfrecommendations/Guidance-Beneficial-Ownership-Legal-Persons.html).
- **The OFAC 50 Percent Rule.** A company owned 50% or more in aggregate, directly or indirectly, by blocked persons is itself blocked, even when no list names it. [OFAC FAQ 401](https://ofac.treasury.gov/faqs/topic/1521).
- **The UK test differs.** OFSI does not simply add up different designated persons' holdings. The UK limb is "more than 50%" held by one designated person, or control. The memo gives both verdicts from the same graph. [OFSI guidance](https://www.gov.uk/government/publications/financial-sanctions-general-guidance/uk-financial-sanctions-general-guidance), section 4.1.4.

The relationships that matter are ownership with a stake band (`OWNS`), control without a stake (`CONTROLS`), past ownership with the date it ceased (`OWNED`), and the link from a company or person to a sanctions-list entry (`LISTED_AS`, `UK_LISTED_AS`).

The idea comes from judge Michael Hunger's [relate-ideas](https://github.com/jexp/relate-ideas) list, under "Investigate & Expose": "Company Ownership Rings" and "Sanctions & Supply-Chain Screening".

## How it uses Relate

- **Mode:** single file. `linkmap.rl` at the repo root, 94,056,448 bytes (`results/store_info.json`), always opened with `--read-only`.
- **Why this mode:** a judge, an analyst or an agent gets the whole graph by cloning the repo. There is no server to start, no credentials, and no company name leaves the machine. A memo is a set of read-only statements, so one file with no writer lease is enough. The same file is opened by the CLI and the Python driver, served read-only over MCP and Bolt by `relate serve`, and cut into per-company closures for the WASM build in the browser. The what-if runs its writes inside a transaction on a copy and rolls them back.
- **What the graph models:** UK companies and the people who own or control them, past owners with the date their stake ended, the US, UK and EU sanctions lists with the matches between them, and the parents GLEIF declares for UK companies. Counts are from `results/graph_counts.txt`, `results/regime_join_counts.txt` and `results/gleif_layer_counts.txt`.

| Nodes | Count | Relationships | Count |
|---|---|---|---|
| Company | 1,011,235 | `OWNS` (with `shares_lo`, `shares_hi`) | 1,028,575 |
| Person | 328,129 | `OWNED` (ceased stakes, with `notified_on`, `ceased_on`) | 652 |
| Sanctioned (OFAC SDN) | 17,717 | `CONTROLS` (control kinds) | 175,439 |
| UKDesignated (UK Sanctions List, with `designated_on`) | 5,764 | `LISTED_AS` | 136 |
| ListedName (one per listed name or alias of an individual, with a vector) | 25,931 | `UK_LISTED_AS` | 74 |
| Flag (register statements, exemptions) | 28 | `HAS_FLAG` | 23,617 |

Stakes are published as bands (for example 25-50%), so each chain is an interval: the product of the lower bounds and the product of the upper bounds. Chains sum per owner and cap at 100. A person is **confirmed** when the lower bound reaches the threshold and **possible** when only the upper bound does.

| Relate feature | Where LinkMap uses it |
|---|---|
| Variable-length and cyclic Cypher paths | every memo statement in `queries/`, ownership loops |
| Vector index and `SEARCH` with a filter inside it | person matching by name and birth month (`scripts/person_matching.py`) |
| Full-text index | company name search (`queries/search_company.cypher`) |
| Python driver `relate-db`, transactions with rollback | the designation what-if (`scripts/what_if.py`) |
| WASM build `@relate/relate-wasm` | the memo, console and portfolio in the browser (`web/`) |
| `relate serve --mcp stdio` | agents ask questions over MCP (`results/mcp_transcript.txt`) |
| `relate serve --bolt` | Neo4j Browser and `neo4j-driver` (`results/bolt_check.txt`) |
| `relate push` and `relate pull` | round trip through Neo4j Community (`results/neo4j_roundtrip.txt`) |
| `relate run` extension | the `linkmap` importer (`extension/`) |
| Python package and `neo4j-viz` in a notebook | chains, the OFAC path, loops and the what-if (`notebooks/linkmap_tour.ipynb`, `results/notebook_check.txt`) |
| Markdown codec (directory store) | a case file per company, one note per node, that opens in Obsidian and diffs in git (`cases/02873779/`, `scripts/case_vault.py`, `results/case_vault.txt`) |
| Graph algorithms over the store, checked in Neo4j GDS | ownership groups, loops of any length, PageRank (`results/graph_algorithms.txt`, `results/neo4j_gds.txt`) |

## Setup and run

Prerequisites: `git`, `python3` and Relate. Node is needed only for the web checks, and `pip install relate-db` only for the what-if scripts.

```
curl -sSfL https://relatedb.ai/install.sh | bash
git clone git@github.com:ashutosh887/linkmap.git
cd linkmap
./setup.sh 01544410
```

`setup.sh [company_number]` prints the memo for the number (default `00186222`). Other entry points:

```
python3 scripts/memo.py 02873779
python3 scripts/search.py "selvic shipping" --pick 1
relate --database ./linkmap.rl --read-only --mode envelope "MATCH (n) RETURN count(n) AS n"
relate serve --mcp stdio --database ./linkmap.rl --read-only --safe
relate serve --database ./linkmap.rl --read-only --bolt 7687 --auth neo4j:linkmap
```

To rerun every check, see `REPRODUCE.md`. The web app source is in `web/`.

## Where the data lives

`linkmap.rl` is committed at the repo root, 94.1 MB, so a judge can open it without rebuilding. Rebuild steps are in `scripts/` (`scripts/fetch_psc.sh`, `scripts/build_graph.py`, `scripts/build_sanctions.py`, `scripts/build_uk_sanctions.py`), then `scripts/expand_store.sh linkmap.rl linkmap.rl` adds the EU list and the GLEIF parents. The raw downloads and intermediate files are not committed. Every measured number has its output in `results/`.

| Source | Snapshot | Licence |
|---|---|---|
| Companies House PSC snapshot (ownership, control, statements) | 2026-12-01 | Open Government Licence v3.0 |
| Companies House BasicCompanyData (names, numbers, status) | December 2026 | Open Government Licence v3.0 |
| OFAC SDN list and aliases | downloaded 2026-12-01 | US government work, public domain |
| UK Sanctions List (FCDO) | report date 01-Dec-2026 | Open Government Licence v3.0, assumed (see Limits) |
| EU Consolidated Financial Sanctions File 1.1 | generated 2026-11-27 | European Commission reuse notice (Decision 2011/833/EU) |
| GLEIF Golden Copy, Level 1 and Level 2 | published 2026-12-02 | CC0 1.0 |
| UN Security Council Consolidated List | generated 2026-12-03 | UN terms of use, no redistribution: not in the committed store, opt-in local step |

Full source lines and licence notes are in `data/LICENCES.md`.

## What the memo shows

- **Owners at 25% or more** through chains of up to 4 hops, each with its band, its chains and a witness count (`k of N` ownership relationships).
- **OFAC, UK and EU verdicts** side by side, with the chain and the match strength of each blocker. The UN line says the list is not loaded unless it was added locally. The page and the CLI memo (`scripts/memo.py`) show the same four regime cells.
- **Declared parents (GLEIF)**: the direct and ultimate parents GLEIF records, marked when the PSC register does not show them. A control path, never a share. In the page memo and the CLI memo.
- **Owners on the designation date,** and stakes that ended after a UK designation, as divestments to review.
- **Control paths, register flags and ownership loops to review.**
- **INCOMPLETE** when a chain stops at an owner with no ownership record. A verdict of not blocked does not cover what sits behind that owner.
- **One designation away:** up to 5 parties whose designation alone would put the company at a confirmed 50% or more. A lower bound, not a risk score.
- **A verdict badge** to embed, a Cypher console with the memo's statements, and a Markdown download.

Around the memo: `/portfolio` screens up to 500 numbers in the browser and shows what changed since the previous run, which it remembers in the browser, `/what-if` ranks parties by what one designation would reach, and `/how-it-works` has the Bolt and MCP steps. Each section is explained in [docs/METHOD.md](docs/METHOD.md).

![The LinkMap landing page with a real memo and real example companies](assets/readme/linkmap-site-home.png)

[![The live screening memo for CEVA GROUND LOGISTICS UK LIMITED (01544410)](assets/readme/linkmap-memo-01544410.png)](https://trylinkmap.vercel.app/screen/01544410)

*CEVA Ground Logistics UK (01544410): the owner at designation, and when its stake ended. The screenshots are the first screen of the live pages at 1280 px wide (`web/scripts/readme_shots.mjs`).*

## Results

Each number comes from a script in `scripts/` that writes to `results/`. The full list, with scripts and caveats, is in [docs/RESULTS.md](docs/RESULTS.md).

| Result | Number | Output |
|---|---|---|
| Companies blocked by the OFAC 50 Percent Rule through company blockers | 28, of which a list lookup finds 3 | `results/ofac50_counts.txt` |
| Frozen PSC declarations recovered as confirmed through chains, with the declared edge held out | 158 of 500 (31.6%) | `results/eval_results.txt` |
| Computed band overlaps the declared band | 462 of 500 (92.4%) | `results/eval_results.txt` |
| Corporate-only companies where LinkMap names a person at 25% or more, confirmed | 124,042 of 460,100 (26.96%) | `results/usefulness.txt` |
| Full memo, 8 statements, median | 4.9 ms | `results/memo_timing.txt` |
| Store size | 94,056,448 bytes | `results/store_info.json` |
| UK companies owned or controlled under the EU test with no OFAC or UK verdict | 8 (5 counting company blockers only) | `results/four_regime_counts.txt` |
| UK companies with a GLEIF-declared parent that their PSC chain does not show | 3,108 | `results/gleif_layer_counts.txt` |
| Chains still standing on the live Companies House pages | 20 of 20 | `results/handcheck_live.txt` |
| Independent plain-Python walk agrees with the store | 364 of 364 companies | `results/independent_walk.txt` |
| Page memos identical to the CLI memo, OFAC, UK, EU and GLEIF parents included, live site | 200 of 200 random, 75 of 75 with an OFAC, UK or EU verdict, 759 of 759 in an ownership loop | `results/web_api_parity.txt` (local build: `results/web_api_parity_local.txt`) |
| INCOMPLETE label and One designation away, CLI and page identical | 337 of 337 | `results/incomplete_parity.txt` |
| Companies labelled INCOMPLETE | 432,110 (42.73%) | `results/incomplete_counts.txt` |
| Companies with a One designation away section | 730,063 (72.20%) | `results/one_away_counts.txt` |
| Portfolio screening, page against CLI | 100 of 100 | `results/portfolio_check.txt` |
| Cypher gate, statements and recipes | 28 of 28 | `results/cypher_gate.txt` |
| Agent pack recipes | 10 of 10 | `results/agent_pack_check.txt` |
| Console checks | every check passes, 0 failed | `results/console_check.txt` |
| Linked repo paths and routes that exist | 59 of 59 | `results/web_link_check.txt` |
| Cold load to first memo on the live site, headless Chromium | 1,209 ms (engine load 316 ms) | `results/web_api_timing.txt` |
| Memo statements in the browser's WASM engine, median | 5.1 ms | `results/web_api_timing.txt` |
| Browser name search, recall@1 on 200 queries: hybrid against prefix only | 99.5% against 21.0% | `results/name_search_eval.txt` |
| Extension store against the reference build | verdict MATCH | `results/extension_counts.txt` |
| Browser interaction check, local run of the site | 0 failed | `results/web_interaction_check_live.txt` |
| Lighthouse on `/` (performance, accessibility, best practices, SEO) | 98, 100, 100, 100 | `results/lighthouse.txt` |

The 3 of 28 is the share a list lookup finds because the company is directly listed. The other 25 are blocked and on no list. The 158 of 500 comes from the same register as the declarations, so it is a hold-out test, not an outside check; see Limits.

## Neo4j: Browser, driver, push and pull

The same `linkmap.rl` opens in Neo4j's own tools. `relate serve` speaks Bolt, so Neo4j Browser and the official drivers connect without an export.

```
relate serve --database ./linkmap.rl --read-only --bolt 7687 --auth neo4j:linkmap
```

Open https://browser.neo4j.io/?connectURL=bolt://neo4j@localhost:7687 and enter the password `linkmap`. Upload `scripts/bolt/linkmap_saved_queries.csv` in the Queries panel to get 20 saved queries, including the John Lewis loop and the 14-company Clarion loop. All 17 runnable queries pass against the store (`results/saved_queries_check.txt`).

![The OFAC 50% path to Robinbest (02873779) in Neo4j Browser](assets/readme/neo4j-browser-50-percent-02873779.png)

- **Driver:** the official `neo4j-driver` 6 reads the store over Bolt 5.4 (`results/bolt_check.txt`).
- **Push and pull:** `relate push` sends the Robinbest closure (02873779) to Neo4j Community in Docker. `relate pull` brings it back into a new store, and the memo verdicts are identical (`results/neo4j_roundtrip.txt`).
- **Graph Data Science:** `scripts/bolt/neo4j_gds.py` pushes two scopes to Neo4j Community with the free GDS plugin: the 791 companies on an ownership loop and the largest ownership group (66,543 nodes). `gds.scc` returns the same 369 loops as networkx on the whole store, and the `gds.pageRank` top 10 matches networkx in order (`results/neo4j_gds.txt`).
- **Not tested:** `relate push` to Aura, whole-store push, and vector properties, which Neo4j Community cannot hold.

Steps, caveats and four screenshots are in [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md).

## Ownership groups and longer loops

Relate has no algorithm library, so `scripts/graph_algorithms.py` reads the 1,028,575 `OWNS` edges through `relate-db` and runs networkx (`results/graph_algorithms.txt`):

- 227,857 ownership groups. The largest has 66,543 companies and people.
- Strongly connected components find every one of the 759 loop companies from the Cypher loop query, plus 32 companies in loops of 4 to 14 companies that the 2- and 3-loop query cannot reach. The largest is 14 Clarion Events and PSPA holding companies. `queries/ownership_loops_long.cypher` confirms it in Cypher.
- 1,852 foreign owners carry a placeholder registration number such as `N/A`, `NONE` or `00000000`. 133 of these nodes merge more than one foreign owner (2,682 edges). None has an incoming edge, so no chain runs through two merged owners, but the owner name shown for those edges can be wrong.

The notebook `notebooks/linkmap_tour.ipynb` runs the same steps and draws the paths with `neo4j-viz`: `pip install -r notebooks/requirements.txt`, then `jupyter lab notebooks/linkmap_tour.ipynb`.

![The 14-company Clarion and PSPA ownership loop, drawn with neo4j-viz](assets/notebook/clarion-14-company-loop.png)

## MCP and coding agents

`relate serve --mcp stdio --database ./linkmap.rl --read-only --safe` exposes two tools, `read_cypher` and `get_schema`. `--read-only` stops writes. `--safe` refuses unbounded reads, so statements carry a `LIMIT`. A write attempt returns "Only MATCH queries are allowed for read-query".

`results/mcp_transcript.txt` records a real session with four questions: a 25% threshold through a company chain (00186222), OFAC against the UK test on 01573317, a name search then memo for "selvic shipping", and the loops longer than three companies. It also records the two refusals: a write, and an unbounded read that `--safe` rejects with `SafeModeViolation`. Rerun with `python3 scripts/mcp_transcript.py`. Client setup for Kiro, Claude Code and Cursor is in `agent/README.md`, and `agent/SKILL.md` gives an agent ten tested recipes.

## Limits

- **Bands, not exact stakes.** The register publishes bands, so results are intervals. Confirmed uses lower bounds and is conservative.
- **Person matches are leads to review, never identities.** A person is matched by name plus birth month and year. Two people can collapse into one node, and one person can split into two.
- **Company matches by name are leads.** A company matched by registration number is a match. 45 of 91 SDN numbers and 5 of 16 UK numbers do not exist in Companies House data and are not joined (`results/sanctions_join_counts.txt`).
- **Designation dates are UK only.** The OFAC files read here carry no designation date.
- **UK Sanctions List licence.** The page gives no separate licence for the data files. Open Government Licence v3.0 is an assumption.
- **Snapshot.** Everything is as of 2026-12-01. The store is not updated.
- **INCOMPLETE marks where the screen stopped.** It does not mean anything is hidden.
- **One designation away is a lower bound, not a risk score.** It shows on 72.20% of memos because any parent with 50% or more counts.
- **The 20 of 20 live check is narrow.** It tests ownership links on the live register, for 20 companies. It does not test whether an owner is the same entity as its list entry.
- **The hold-out is not independent.** The declarations and the chains come from the same register.
- **Browser search is hybrid.** A name prefix match runs first, with a fuzzy fallback that tolerates typos, dropped LIMITED and reordered words (`scripts/name_search_eval.mjs`, `results/name_search_eval.txt`). CLI name search takes about 4.6 s because the full-text index is rebuilt each time the store opens.
- **Browsers.** The site was tested in headless Chromium only. The interaction check in `results/web_interaction_check_live.txt` ran against a local copy of the site at 127.0.0.1, not the live URL.
- **The extension store is uncompacted.** `relate run linkmap` matches the reference build on every count (verdict MATCH), but the final `relate clone` compaction needs the store path, so the extension store is 344.7 MB against the 92.7 MB reference build, before the EU and GLEIF layers (`results/extension_counts.txt`).
- **Not legal advice.** A memo is a lead list for a compliance analyst, not a sanctions determination.

The full list is in [docs/RESULTS.md](docs/RESULTS.md).

## Licences

- LinkMap code: MIT (`LICENSE`).
- Companies House data: Open Government Licence v3.0. Contains public sector information licensed under the Open Government Licence v3.0.
- UK Sanctions List (FCDO): Open Government Licence v3.0, assumed.
- OFSI financial sanctions guidance, quoted in part: Open Government Licence v3.0.
- OFAC SDN list: US government work, public domain.
- Relate is Apache-2.0.

Sources and links are in `data/LICENCES.md`.

## AI use

There is no language model in the product. Every memo line comes from a Cypher statement over the store, and the MCP server only runs read-only Cypher. AI coding assistants helped write and review the scripts, queries, web app and this README. Every number comes from the scripts and files named above.

## Relate telemetry

Relate collects anonymous usage metrics by default. To turn them off, run `relate telemetry off`. `relate telemetry status` shows the current state.

## More detail

- [docs/METHOD.md](docs/METHOD.md): how the memo is built, person matching, loops, INCOMPLETE, the what-if, the web app.
- [docs/RESULTS.md](docs/RESULTS.md): every measured result and every limit.
- [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md): Neo4j, MCP, the agent pack and the Relate extension.
- `REPRODUCE.md`: rerun every check.
