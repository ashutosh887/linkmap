# LinkMap

LinkMap tells you who owns a UK company, through chains of other companies, and whether the US, UK or EU sanctions rules reach it when no list names it. The answer is a screening memo. Every line is a Cypher statement over one Relate store in this repo, so you can re-run it.

It is for a compliance analyst, a sanctions lawyer or a journalist who has a company number or an LEI and needs a lead list, not a determination.

**Measured headline.** 28 UK companies are blocked under the OFAC 50% rule through listed companies. 25 of the 28 are on no list. A list lookup finds 3 (`results/ofac50_counts.txt`).

## Try it in 30 seconds

**In the browser, nothing to install:** open [trylinkmap.vercel.app/screen/02873779](https://trylinkmap.vercel.app/screen/02873779). Robinbest Limited is blocked under OFAC and not owned or controlled under the UK test, on the same chain. Search any of the 1,011,235 UK companies from the home page, or paste an LEI for a company elsewhere.

**On your machine, three commands:**

```
curl -sSfL https://relatedb.ai/install.sh | bash
git clone https://github.com/ashutosh887/linkmap.git && cd linkmap
./setup.sh 02873779
```

`setup.sh` opens `linkmap.rl` read-only and prints the memo.

[![The live screening memo for ROBINBEST LIMITED (02873779): OFAC blocked, UK not owned or controlled](assets/readme/linkmap-memo-02873779.png)](https://trylinkmap.vercel.app/screen/02873779)

*Robinbest Limited (02873779) on the live site.*

**Then try one of these:**

| Try | How |
|---|---|
| The owner on a UK designation day | [01544410](https://trylinkmap.vercel.app/screen/01544410) |
| Ask what one new designation would reach | [/what-if](https://trylinkmap.vercel.app/what-if) |
| Screen a company outside the UK | `python3 scripts/global_memo.py 5299007PQV6X4DPL9Y20`, or `/entity/<LEI>` on the site |
| Let an agent query the graph | `relate serve --mcp stdio --database ./linkmap.rl --read-only --safe` ([transcript](results/mcp_transcript.txt)) |
| Open the store in Neo4j Browser | `relate serve --database ./linkmap.rl --read-only --bolt 7687 --auth neo4j:linkmap`, see [Neo4j Browser](#neo4j-browser-the-driver-and-gds-open-the-same-store) |

## What it covers

| Scope | What LinkMap does | Where it is |
|---|---|---|
| UK register | Ownership chains from the Companies House PSC snapshot, as share bands, up to 4 hops for owners and 6 for sanctions tests | `linkmap.rl`, 1,011,235 Company nodes, of which 288,422 are foreign or unresolved owners (`results/graph_counts.txt`) |
| Sanctions lists | OFAC SDN, UK Sanctions List and EU consolidated list in the committed store. The UN list is an opt-in local step | rulings per regime on every memo |
| Worldwide, by LEI | GLEIF consolidation parents checked against the same three lists. GLEIF has no percentages, so the OFAC reading is "control indicated, percentage unknown" | `linkmap-global.rl`, `/entity/<LEI>`, [docs/GLOBAL.md](docs/GLOBAL.md) |
| Second register | Latvia's Enterprise Register gives exact shareholdings. Built and measured, not in the committed store | [docs/LV.md](docs/LV.md) |

The US and UK rules give different answers on the same graph. Of 64 UK companies with a verdict under either regime, 35 are OFAC blocked and not owned or controlled under the UK test. Counting listed companies only, it is 25 of 42 (`results/sanctions_verdict_counts.txt`). Under the EU test, 12 UK companies are owned or controlled with no OFAC, UK or UN verdict, 7 counting listed companies only (`results/four_regime_counts.txt`). Outside the UK, 101 LEI entities have a listed parent in their GLEIF chain, 100 of them outside the UK (`results/global_listed_parent_counts.txt`).

Not legal advice. Every line is a lead for an analyst to check.

## Contest period and reuse

Built for the Relate by Neo4j Hackathon. The first commit is dated 2026-12-01, after the 11 Nov start (`git log --reverse`). Everything in `scripts/`, `queries/`, `web/src/` and `extension/` was written for this entry during the contest period. Reused material is third-party only: Relate, `relate-db`, networkx, `neo4j-viz`, the packages in `web/package.json`, and the open data in the table under "Where the data lives".

## Use case

A bank, a lawyer or a journalist needs to know who stands behind a UK company. The Companies House page lists only the direct owners, often just another company, and someone follows the chain above it by hand. Two sanctions rules make that chain matter.

Under the 25% rule of FATF and the UK PSC regime, a person with 50% of a company that holds 50% of the target is a beneficial owner of the target, and the target's register page does not name them ([FATF guidance](https://www.fatf-gafi.org/en/publications/Fatfrecommendations/Guidance-Beneficial-Ownership-Legal-Persons.html)).

The OFAC 50% rule blocks a company that listed parties own 50% or more of in aggregate, directly or indirectly, even when no list names the company ([OFAC FAQ 401](https://ofac.treasury.gov/faqs/topic/1521)).

The UK test differs. OFSI "would not simply aggregate different designated persons' holdings". Its limb is more than 50% held by one designated person, or control ([OFSI guidance](https://www.gov.uk/government/publications/financial-sanctions-general-guidance/uk-financial-sanctions-general-guidance), section 4.1.4). The EU test aggregates 50% or more and counts control (EU Best Practices, Council doc. 11623/24, paras 63 to 64). The memo gives all three verdicts from the same graph.

The idea comes from judge Michael Hunger's [relate-ideas](https://github.com/jexp/relate-ideas) list, under "Investigate & Expose": "Company Ownership Rings" and "Sanctions & Supply-Chain Screening".

## How it uses Relate

**Mode.** Single file. The store `linkmap.rl` sits at the repo root, 94,056,448 bytes (`results/store_info.json`), and every command opens it with `--read-only`.

**Why this mode.** Cloning the repo gives a judge, an analyst or an agent the whole graph, with no server, no credentials, and no company name leaving the machine. A memo is a set of read-only statements, so one store with no writer lease is enough. The CLI and the Python driver open the same store, `relate serve` exposes it read-only over MCP and Bolt, and `scripts/build_shards.py` cuts it into shards that the browser loads into the WASM build. The what-if writes inside a transaction on a copy and rolls back.

**What the graph models.** UK companies and their owners, past owners with the date their stake ended, the US, UK and EU sanctions lists with their matches, and the parents GLEIF declares for UK companies. Counts come from `results/graph_counts.txt`, `results/regime_join_counts.txt` and `results/gleif_layer_counts.txt`.

| Nodes | Count | Relationships | Count |
|---|---|---|---|
| Company | 1,011,235 | `OWNS` (with `shares_lo`, `shares_hi`) | 1,028,575 |
| Person | 328,129 | `OWNED` (ended stakes, with `notified_on`, `ceased_on`) | 652 |
| Sanctioned (OFAC SDN) | 17,717 | `CONTROLS` (control kinds) | 175,439 |
| UKDesignated (UK Sanctions List, with `designated_on`) | 5,764 | `LISTED_AS` | 136 |
| ListedName (one per listed name or alias of an individual, with a vector) | 25,931 | `UK_LISTED_AS` | 74 |
| Flag (register statements, exemptions) | 28 | `HAS_FLAG` | 23,617 |

Stakes come as bands such as 25-50%, so a chain's effective stake is an interval, the product of the lower bounds to the product of the upper bounds, summed per owner and capped at 100. A person is confirmed when the lower bound reaches the threshold and possible when only the upper bound does. The sanctions tests do not multiply. Under OFAC FAQ 401 a company owned 50% or more by blocked parties is itself blocked and its own stakes count in full, and the EU and UK tests follow the same idea with their own thresholds. `tests/ofac_faq401_fixture` holds 18 hand-made ownership trees taken from OFAC FAQs 398, 399 and 401, OFSI 4.1 and EU Best Practices para 63, and the Python and Cypher paths agree with all 123 expected verdicts (`results/ofac_faq401_check.txt`).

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

You need `git`, `python3` and Relate. Node is only for the web checks, and `pip install relate-db` only for the what-if scripts.

```
curl -sSfL https://relatedb.ai/install.sh | bash
git clone https://github.com/ashutosh887/linkmap.git
cd linkmap
./setup.sh 01544410
```

`setup.sh [company_number]` checks `relate` and `python3`, opens `linkmap.rl` read-only, prints the company count and then the memo for the number (default `00186222`). Other entry points:

```
python3 scripts/memo.py 02873779
python3 scripts/search.py "selvic shipping" --pick 1
relate --database ./linkmap.rl --read-only --mode envelope "MATCH (n) RETURN count(n) AS n"
relate serve --mcp stdio --database ./linkmap.rl --read-only --safe
relate serve --database ./linkmap.rl --read-only --bolt 7687 --auth neo4j:linkmap
```

`REPRODUCE.md` reruns every check. The web app source is in `web/`.

## Where the data lives

The repo root holds `linkmap.rl`, 94.1 MB, so a judge can open it without a rebuild. To rebuild, run `scripts/fetch_psc.sh`, `scripts/build_graph.py`, `scripts/build_sanctions.py` and `scripts/build_uk_sanctions.py`, then `scripts/expand_store.sh linkmap.rl linkmap.rl` to add the EU list and the GLEIF parents. Raw downloads and intermediate files stay out of git.

| Source | Snapshot | Licence |
|---|---|---|
| Companies House PSC snapshot (ownership, control, statements) | 2026-12-01 | Open Government Licence v3.0 |
| Companies House BasicCompanyData (names, numbers, status) | December 2026 | Open Government Licence v3.0 |
| OFAC SDN list and aliases | downloaded 2026-12-01 | US government work, public domain |
| UK Sanctions List (FCDO) | report date 01-Dec-2026 | Open Government Licence v3.0, assumed (see Limits) |
| EU Consolidated Financial Sanctions File 1.1 | generated 2026-11-27 | European Commission reuse notice (Decision 2011/833/EU) |
| GLEIF Golden Copy, Level 1 and Level 2 | published 2026-12-02 | CC0 1.0 |
| UN Security Council Consolidated List | generated 2026-12-03 | UN terms of use forbid redistribution, so the committed store leaves it out; adding it is an opt-in local step |

`data/LICENCES.md` has the full source lines and licence notes.

## Outside the UK: any LEI

`linkmap-global.rl` (20,492,288 bytes, `results/global_build.txt`) screens companies in any country. It holds 186,774 LEI entities that have a GLEIF parent, a child or a list edge, out of the 3,514,651 in the GLEIF Golden Copy, plus their consolidation chains and OFAC, UK and EU list matches. It uses the same name guards as the UK store and adds one more: exactly one LEI may carry a matched name. Within their chains, 101 entities have a listed parent, 100 of them outside the UK, for example Lukoil International GmbH in Austria and Nayara Energy Singapore (`results/global_listed_parent_counts.txt`). GLEIF records consolidation and no percentages, so the OFAC reading is "control indicated, percentage unknown". Run `python3 scripts/global_memo.py 5299007PQV6X4DPL9Y20`. On the site the same memo is at `/entity/<LEI>`. The browser memo matched the CLI on 135 of 135 LEIs (`results/global_parity.txt`). [docs/GLOBAL.md](docs/GLOBAL.md) has the method and the limits.

## What the memo shows

- Owners at 25% or more through chains of up to 4 hops, each with its band, its chains and a witness count (`k of N` ownership relationships).
- OFAC, UK and EU verdicts side by side, with the chain and the match strength of each listed party. The UN cell says the list is not loaded unless you added it locally. The page and the CLI memo (`scripts/memo.py`) show the same four cells.
- Declared parents from GLEIF, direct and ultimate, marked when the PSC register does not show them. A declared parent is a control path and never adds to a share.
- Owners on the designation date, and stakes that ended after a UK designation, as divestments to review.
- Control paths, register flags and ownership loops to review.
- INCOMPLETE when a chain stops at an owner with no ownership record. A verdict of not blocked does not cover what sits behind that owner.
- One designation away, up to 5 parties whose designation alone would put the company at a confirmed 50% or more. It is a lower bound, not a risk score.
- A verdict badge to embed, a Cypher console with the memo's statements, and a Markdown download.

`/portfolio` screens up to 500 numbers in the browser and shows what changed since your previous run. `/what-if` ranks parties by what one designation would reach. [docs/METHOD.md](docs/METHOD.md) explains each section.

![The LinkMap landing page with a real memo and real example companies](assets/readme/linkmap-site-home.png)

[![The live screening memo for CEVA GROUND LOGISTICS UK LIMITED (01544410)](assets/readme/linkmap-memo-01544410.png)](https://trylinkmap.vercel.app/screen/01544410)

*CEVA Ground Logistics UK (01544410), with the owner at designation and the date its stake ended. Live pages at 1280 px, taken by `web/scripts/readme_shots.mjs`.*

## Results

A script in `scripts/` writes each number to `results/`. [docs/RESULTS.md](docs/RESULTS.md) has the full list with scripts and caveats.

| Result | Number | Output |
|---|---|---|
| Companies blocked under the OFAC 50% rule through listed companies | 28, of which a list lookup finds 3 | `results/ofac50_counts.txt` |
| Frozen PSC declarations recovered as confirmed through chains, with the declared edge held out | 158 of 500 (31.6%) | `results/eval_results.txt` |
| Computed band overlaps the declared band | 462 of 500 (92.4%) | `results/eval_results.txt` |
| Companies with only corporate owners on the register where LinkMap names a person at 25% or more, confirmed | 124,042 of 460,100 (26.96%) | `results/usefulness.txt` |
| Full CLI memo, 15 statements (6 ownership, 9 screening; loops not timed), median | 12.9 ms | `results/memo_timing.txt` |
| Store size | 94,056,448 bytes | `results/store_info.json` |
| UK companies owned or controlled under the EU test with no OFAC or UK verdict | 12 (7 counting listed companies only) | `results/four_regime_counts.txt` |
| UK companies with a GLEIF declared parent that their PSC chain does not show | 3,108 | `results/gleif_layer_counts.txt` |
| `scripts/ofac50.py` rule against the five worked examples on OFAC FAQ 401, stakes and verdicts | 5 of 5 match the fixture | `results/ofac_faq401_text_check.txt` |
| Chains still standing on the live Companies House pages | 20 of 20 | `results/handcheck_live.txt` |
| Independent plain-Python walk agrees with the store | 364 of 364 companies | `results/independent_walk.txt` |
| Page memos identical to the CLI memo on the live site, OFAC, UK, EU and GLEIF parents included | 200 of 200 random, 75 of 75 with an OFAC, UK or EU verdict, 759 of 759 in an ownership loop | `results/web_api_parity.txt` (local build: `results/web_api_parity_local.txt`) |
| INCOMPLETE label and One designation away, CLI and page identical | 337 of 337 | `results/incomplete_parity.txt` |
| Companies labelled INCOMPLETE | 432,110 (42.73%) | `results/incomplete_counts.txt` |
| Companies with a One designation away section | 732,869 (72.47%) | `results/one_away_counts.txt` |
| Portfolio screening, page against CLI | 100 of 100 | `results/portfolio_check.txt` |
| Cypher gate, statements and recipes | 45 of 45 | `results/cypher_gate.txt` |
| Agent pack recipes | 10 of 10 | `results/agent_pack_check.txt` |
| Console checks | every check passes, 0 failed | `results/console_check.txt` |
| Linked repo paths and routes that exist | 64 of 64 | `results/web_link_check.txt` |
| Cold load to first memo on the live site, headless Chromium | 1,209 ms (engine load 316 ms) | `results/web_api_timing.txt` |
| Memo statements in the browser's WASM engine, median | 5.2 ms | `results/web_api_timing.txt` |
| Browser name search, recall@1 on 200 queries, hybrid against prefix only | 99.5% against 21.0% | `results/name_search_eval.txt` |
| Extension store against the reference build | verdict MATCH | `results/extension_counts.txt` |
| Browser interaction check, local run of the site | 0 failed | `results/web_interaction_check_live.txt` |
| Lighthouse on `/` (performance, accessibility, best practices, SEO) | 100, 100, 100, 100 | `results/lighthouse.txt` |

A list lookup finds 3 of the 28 because those 3 are listed themselves. The other 25 are blocked and on no list. The 158 of 500 comes from the same register as the declarations, so it is a hold-out test, not accuracy against an outside source (see Limits).

## Neo4j Browser, the driver and GDS open the same store

`relate serve` speaks Bolt, so Neo4j Browser and the official drivers connect to `linkmap.rl` without an export.

```
relate serve --database ./linkmap.rl --read-only --bolt 7687 --auth neo4j:linkmap
```

Open https://browser.neo4j.io/?connectURL=bolt://neo4j@localhost:7687 and enter the password `linkmap`. Upload `scripts/bolt/linkmap_saved_queries.csv` in the Queries panel to get 20 saved queries, among them the John Lewis loop and the 14-company Clarion loop. All 17 runnable queries pass against the store (`results/saved_queries_check.txt`).

![The OFAC 50% path to Robinbest (02873779) in Neo4j Browser](assets/readme/neo4j-browser-50-percent-02873779.png)

The official `neo4j-driver` 6 reads the store over Bolt 5.4 (`results/bolt_check.txt`).

`relate push` sends the Robinbest closure (02873779) to Neo4j Community in Docker, and `relate pull` brings it back into a new store with identical memo verdicts (`results/neo4j_roundtrip.txt`).

`scripts/bolt/neo4j_gds.py` pushes two scopes to Neo4j Community with the free GDS plugin: the 791 companies on an ownership loop and the largest ownership group (66,543 nodes). `gds.scc` returns the same 369 loops as networkx on the whole store, and the `gds.pageRank` top 10 matches networkx in order (`results/neo4j_gds.txt`).

We did not test `relate push` to Aura, a whole-store push, or vector properties, which Neo4j Community cannot hold. [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md) has the steps, caveats and four screenshots.

## Networkx finds 32 loop companies the Cypher loop query cannot reach

Relate has no algorithm library, so `scripts/graph_algorithms.py` reads the 1,028,575 `OWNS` edges through `relate-db` and runs networkx (`results/graph_algorithms.txt`).

- 227,857 ownership groups. The largest has 66,543 companies and people.
- Strongly connected components contain all 759 loop companies from the Cypher loop query, plus 32 in loops of 4 to 14 companies that the 2- and 3-company query misses. The largest holds 14 Clarion Events and PSPA holding companies, and `queries/ownership_loops_long.cypher` confirms it in Cypher.
- 1,852 foreign owners carry a placeholder registration number such as NONE, N/A or 00000000. 133 of these nodes merge more than one foreign owner (2,682 edges). None has an incoming edge, so no chain runs through two merged owners, but the owner name on those edges can be wrong.

The notebook `notebooks/linkmap_tour.ipynb` runs the same steps and draws the paths with `neo4j-viz`. Run `pip install -r notebooks/requirements.txt`, then `jupyter lab notebooks/linkmap_tour.ipynb`.

![The 14-company Clarion and PSPA ownership loop, drawn with neo4j-viz](assets/notebook/clarion-14-company-loop.png)

## An agent answers four questions over read-only MCP

`relate serve --mcp stdio --database ./linkmap.rl --read-only --safe` exposes two tools, `read_cypher` and `get_schema`. `--read-only` stops writes, and `--safe` refuses unbounded reads, so statements carry a `LIMIT`. A write attempt returns "Only MATCH queries are allowed for read-query".

`results/mcp_transcript.txt` records a real session: a 25% threshold through a company chain (00186222), OFAC, UK and EU on 01573317, a name search then memo for "selvic shipping", the loops longer than three companies, and the `SafeModeViolation` refusal of an unbounded read. Rerun it with `python3 scripts/mcp_transcript.py`. `agent/README.md` has client setup for Kiro, Claude Code and Cursor, and `agent/SKILL.md` gives an agent ten tested recipes.

## Limits

- **Ownership chains cover the UK register only.** A chain stops at the first foreign owner and the memo says INCOMPLETE. Outside the UK, `/entity` follows GLEIF consolidation, which has no percentages, so it can say "control indicated" and never "blocked". Latvia has exact percentages in `docs/LV.md` and is not in the committed store.
- **Bands, not exact stakes.** The register publishes bands, so results are intervals. Confirmed uses lower bounds and is conservative.
- **Person matches are leads or matches to review, never identities.** LinkMap matches a person by name plus birth month and year. Two people can collapse into one node, and one person can split into two.
- **Company matches by name are leads.** A company matched by registration number is a match. 45 of 91 SDN numbers and 5 of 16 UK numbers do not exist in Companies House data, and LinkMap counts them without joining them (`results/sanctions_join_counts.txt`).
- **Designation dates are UK only.** The OFAC files LinkMap reads carry no designation date.
- **UK Sanctions List licence.** The page gives no separate licence for the data files. Open Government Licence v3.0 is an assumption.
- **Snapshot, not real time.** Everything is as of 2026-12-01, and nothing updates the store.
- **INCOMPLETE marks where the screen stopped.** It does not mean anything is hidden.
- **One designation away is a lower bound, not a risk score.** It shows on 72.47% of memos because any parent with 50% or more counts.
- **The 20 of 20 live check is narrow.** It tests ownership links on the live register for 20 companies. It does not test whether an owner is the same entity as its list entry.
- **The hold-out is not independent.** The declarations and the chains come from the same register.
- **CLI name search is slow.** "selvic shipping" takes 14,724 ms wall, median (`results/search_timing.txt`), because Relate rebuilds the full-text index each time it opens the store. Browser search is a prefix match with a fuzzy fallback (`scripts/name_search_eval.mjs`, `results/name_search_eval.txt`).
- **Browsers.** We tested the site in headless Chromium only. The interaction check in `results/web_interaction_check_live.txt` ran against a local copy of the site at 127.0.0.1, not the live URL.
- **The extension store is uncompacted.** `relate run linkmap` matches the reference build on every count (verdict MATCH), but an extension cannot run the final `relate clone`, so its store is 344.7 MB against 92.7 MB, before the EU and GLEIF layers (`results/extension_counts.txt`).
- **No Neo4j endorsement.** Neo4j has not reviewed or endorsed LinkMap.
- **Not legal advice.** A memo is a lead list for a compliance analyst, not a sanctions determination.

[docs/RESULTS.md](docs/RESULTS.md) has the full list.

## Licences

- LinkMap code: MIT (`LICENSE`).
- Companies House data: Open Government Licence v3.0. Contains public sector information licensed under the Open Government Licence v3.0.
- UK Sanctions List (FCDO): Open Government Licence v3.0, assumed.
- OFSI financial sanctions guidance, quoted in part: Open Government Licence v3.0.
- OFAC SDN list: US government work, public domain.
- Relate: Apache-2.0.

`data/LICENCES.md` has sources and links.

## AI use

The product has no language model. Every memo line comes from a Cypher statement over the store, and the MCP server runs read-only Cypher only. AI coding assistants helped write and review the scripts, queries, web app and this README. Every number comes from the scripts and files named above.

## Relate telemetry

Relate collects anonymous usage metrics by default. Run `relate telemetry off` to turn them off, and `relate telemetry status` to see the current state.

## More detail

[docs/METHOD.md](docs/METHOD.md) explains the memo, [docs/RESULTS.md](docs/RESULTS.md) lists every result and limit, [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md) covers Neo4j, MCP and the extension, and `REPRODUCE.md` reruns every check.
