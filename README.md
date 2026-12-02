# LinkMap

Type a UK company and get a screening memo: who owns it through chains of other companies, and whether the US or UK sanctions rules treat it as blocked. Every line is a Cypher statement over one Relate file in this repo.

Not legal advice. A lead list for a compliance analyst, every line re-runnable.

## Try it in 30 seconds

- **Browser, nothing to install:** open https://trylinkmap.vercel.app/screen/01544410. The owner on the day of a UK designation, and the day its stake ended.
- **Two laws, one graph:** https://trylinkmap.vercel.app/screen/02873779. OFAC says blocked, the UK test says not owned or controlled.
- **Command line:** with [Relate](https://relatedb.ai/docs/get-started/install) installed,

```
git clone git@github.com:ashutosh887/linkmap.git
cd linkmap
./setup.sh 01544410
```

`setup.sh` checks `relate` and `python3`, opens `linkmap.rl` read-only, prints the company count and the memo for that number.

[![The live screening memo for ROBINBEST LIMITED (02873779): OFAC blocked, UK not owned or controlled](assets/readme/linkmap-memo-02873779.png)](https://trylinkmap.vercel.app/screen/02873779)

*Robinbest Limited (02873779) on the live site: blocked under the OFAC 50 Percent Rule, not owned or controlled under the UK test, from the same graph.*

## Use case

A bank, a lawyer or a journalist has to know who stands behind a UK company. The Companies House page shows the direct owners. Often the only owner shown is another company, and the chain above it has to be followed by hand. The sanctions rules make this matter in two ways.

- **The 25% rule (FATF, and the UK PSC regime).** Beneficial ownership starts at 25%. A person who holds 50% of a company that holds 50% of the target owns 25% of the target, and the target's register page does not show that person. FATF guidance on beneficial ownership of legal persons: https://www.fatf-gafi.org/en/publications/Fatfrecommendations/Guidance-Beneficial-Ownership-Legal-Persons.html
- **The OFAC 50 Percent Rule.** A company owned 50% or more in aggregate, directly or indirectly, by blocked persons is itself blocked, even when no list names it. OFAC FAQ 401: https://ofac.treasury.gov/faqs/topic/1521
- **The UK test differs.** OFSI's general guidance (section 4.1.4) says: "OFSI would not simply aggregate different designated persons' holdings in a company, unless, for example, the shares or rights are subject to a joint arrangement between the designated parties or one party controls the rights of another." The UK limb is "more than 50%", or control. The memo gives both verdicts from the same graph. Guidance: https://www.gov.uk/government/publications/financial-sanctions-general-guidance/uk-financial-sanctions-general-guidance

The relationships that matter are ownership with a stake band (OWNS), control without a stake (CONTROLS: right to appoint directors, significant influence, voting rights), past ownership (OWNED, with the date it ceased) and the link from a company or person to a sanctions-list entry (LISTED_AS, UK_LISTED_AS).

The idea comes from judge Michael Hunger's relate-ideas list, under "Investigate & Expose": "Company Ownership Rings" and "Sanctions & Supply-Chain Screening". https://github.com/jexp/relate-ideas

## How it uses Relate

- **Mode:** single file. `linkmap.rl` at the repo root, 92,684,288 bytes (`results/store_info.json`), always opened with `--read-only`.
- **Why this mode:** a judge, an analyst or an agent gets the whole graph by cloning the repo. There is no server to start and no credentials, and no company name leaves the machine. A memo is a set of read-only statements, so one file with no writer lease is enough. The same file is opened by the CLI and the Python driver, served read-only over MCP and Bolt by `relate serve`, and cut into per-company closures for the WASM build in the browser. The what-if runs its writes inside a transaction on a copy and rolls them back.
- **What the graph models:** UK companies and the people who own or control them, past owners with the date their stake ended, and the US and UK sanctions lists, with the matches between them. Counts from `results/graph_counts.txt`:

| Nodes | Count | Relationships | Count |
|---|---|---|---|
| Company | 1,011,235 | OWNS (with `shares_lo`, `shares_hi`) | 1,028,575 |
| Person | 328,129 | OWNED (ceased stakes, with `notified_on`, `ceased_on`) | 652 |
| Sanctioned (OFAC SDN) | 17,717 | CONTROLS (control kinds) | 175,439 |
| UKDesignated (UK Sanctions List, with `designated_on`) | 5,764 | LISTED_AS | 136 |
| ListedName (one per listed name or alias of an individual, with a vector) | 25,931 | UK_LISTED_AS | 74 |
| Flag (register statements, exemptions) | 28 | HAS_FLAG | 23,617 |

```mermaid
graph LR
  Person["Person<br/>328,129"]
  Company["Company<br/>1,011,235"]
  Flag["Flag<br/>28"]
  Sanctioned["Sanctioned (OFAC)<br/>17,717"]
  UKDesignated["UKDesignated<br/>5,764"]
  ListedName["ListedName<br/>25,931<br/>vector index, no edges"]
  Person -->|"OWNS 1,028,575"| Company
  Person -->|"CONTROLS 175,439"| Company
  Person -->|"OWNED 652"| Company
  Company -->|"HAS_FLAG 23,617"| Flag
  Person -->|"LISTED_AS 136"| Sanctioned
  Person -->|"UK_LISTED_AS 74"| UKDesignated
```

Company nodes also own, control and are listed, so each of those relationships starts at a Person or a Company; the diagram draws each once. There are 465,724 Person, Company, Company chain paths. Built by `scripts/build_graph.py`, with `scripts/person_matching.py` and `scripts/transfers.py`.

Relate features in use, and where:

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
| `relate skill install` | teaches your coding agent Relate |

The queries are in `queries/`. Stakes are published as bands (for example 25-50%), so each chain is an interval: the product of the lower bounds and the product of the upper bounds. Chains sum per owner and cap at 100. A person is **confirmed** when the lower bound reaches the threshold and **possible** when only the upper bound does.

## Setup and run

Prerequisites: `git`, `python3` and Relate. Node only for the web checks, and `pip install relate-db` only for the what-if scripts.

```
curl -sSfL https://relatedb.ai/install.sh | bash
git clone git@github.com:ashutosh887/linkmap.git
cd linkmap
./setup.sh 01544410
```

`setup.sh [company_number]` prints the memo for the number (default `00186222`). First result: the memo for CEVA GROUND LOGISTICS UK LIMITED, shown in "A memo, as text" below.

Other entry points:

```
python3 scripts/memo.py 02873779
python3 scripts/search.py "selvic shipping" --pick 1
relate --database ./linkmap.rl --read-only --mode envelope "MATCH (n) RETURN count(n) AS n"
relate serve --mcp stdio --database ./linkmap.rl --read-only
relate serve --database ./linkmap.rl --read-only --bolt 7687 --auth neo4j:linkmap
```

The browser version needs nothing: https://trylinkmap.vercel.app. Its source is in `web/`.

## Where the data lives

`linkmap.rl` is committed at the repo root, 92.7 MB (92,684,288 bytes), so a judge can open it without rebuilding. Rebuild steps are in `scripts/` (`scripts/fetch_psc.sh`, `scripts/build_graph.py`, `scripts/build_sanctions.py`, `scripts/build_uk_sanctions.py`); the raw downloads and intermediate files are not committed. Every measured number has its output in `results/`.

| Source | Snapshot | Licence |
|---|---|---|
| Companies House PSC snapshot (ownership, control, statements) | 2026-12-01 | Open Government Licence v3.0 |
| Companies House BasicCompanyData (names, numbers, status) | December 2026 | Open Government Licence v3.0 |
| OFAC SDN list and aliases | downloaded 2026-12-01 | US government work, public domain |
| UK Sanctions List (FCDO) | report date 01-Dec-2026 | Open Government Licence v3.0, assumed (see Limits) |

Full source lines and licence notes are in `data/LICENCES.md`.

## What the memo shows

Each item is a section of the memo on the site and in `scripts/memo.py`.

- **Owners at 25% or more** through chains of up to 4 hops, each with its band, its chains and a witness count (`k of N` ownership relationships).
- **OFAC and UK verdicts** side by side, with the chain and the match strength of each blocker.
- **Owners on the designation date** and stakes that ended after a UK designation, as divestments to review.
- **Control paths, register flags and ownership loops to review.**
- **INCOMPLETE** when a chain stops at an owner with no ownership record. The memo names that owner. A verdict of not blocked does not cover what sits behind it.
- **One designation away:** up to 5 parties whose designation alone would put the company at a confirmed 50% or more. A lower bound, not a risk score.
- **A verdict badge** to embed, a Cypher console with the memo's statements, and a Markdown download.

Around the memo: `/portfolio` screens up to 500 numbers in the browser, `/what-if` ranks parties by what one designation would reach, and `/how-it-works` has an "Open in Neo4j or your agent" block with the Bolt and MCP steps.

![The LinkMap landing page with a real memo and real example companies](assets/readme/linkmap-site-home.png)

[![The live screening memo for CEVA GROUND LOGISTICS UK LIMITED (01544410)](assets/readme/linkmap-memo-01544410.png)](https://trylinkmap.vercel.app/screen/01544410)

*CEVA Ground Logistics UK (01544410): the owner at designation, and when its stake ended. Screenshots are the first screen of the live pages at 1280 px wide (`web/scripts/readme_shots.mjs`), taken before the INCOMPLETE label and the badge were added.*

## Results

Every number below comes from a script in `scripts/` that writes its output to `results/`. Rerun the script to reproduce it.

**A list lookup finds 3 of the 28 companies the OFAC 50 Percent Rule blocks through company blockers. LinkMap finds all 28, each with its chain.**
Script: `scripts/ofac50.py`. Output: `results/ofac50_counts.txt` ("company-blockers-only confirmed (lo>=50): 28", "confirmed and directly listed: 3", "confirmed, blocked but on no list: 25"). The 28 are blocked at a lower-bound aggregate of 50% or more. Another 10 are possibly blocked (upper bound only). Blockers here are companies matched to a list entry by registration number or by a strong name match.

**Of 500 frozen PSC declarations with the declared edge held out, LinkMap recovers 158 (31.6%) as confirmed through chains alone, and the other 342 as possible within the register's bands.**
Script: `scripts/eval_run.py` (set built by `scripts/eval_build_set.py`). Output: `results/eval_results.txt`, `results/eval_results.json`. The computed band overlaps the declared band for 462 of 500 (92.4%), and none was missed. The frozen set's checksum is in `evals/frozen_set.sha256`. The held-out edge was never used.

**For 460,100 companies whose register page shows only corporate owners and no person, LinkMap names a natural person at 25% or more, confirmed, for 124,042 (26.96%).** Counting possible matches as well, it names one for 239,112 (51.97%). The register page names zero persons for these companies, by construction of the population.
Script: `scripts/usefulness.py`. Output: `results/usefulness.json`, `results/usefulness.txt`. The batched statement was checked against `queries/effective_ownership.cypher` on 300 companies with 0 mismatches.

**A full screening memo runs 8 statements in 4.9 ms median** (min 4.7, max 6.9) over 50 random companies, seed 887. The witness count N (1,204,014 ownership edges) takes 445.9 ms once per store and is reported separately.
Script: `scripts/time_memos.py`. Output: `results/memo_timing.txt`.

**The store is 92.7 MB** (92,684,288 bytes, `ls -l linkmap.rl`; `results/store_info.json`). Node and relationship counts: `scripts/build_graph.py`, output `results/graph_counts.txt`.

**20 of 20 checked chains still stand on the live Companies House pages**, checked on 2026-12-01 against the earlier store. The set (checksum unchanged) was not fetched again after the rebuild. These are seeded, frozen company-blocked entities that no list names. Script: `scripts/handcheck_live_select.py` and `scripts/handcheck_live_check.py`. Output: `results/handcheck_live.txt`, set checksum in `evals/handcheck_live_set.sha256`. See Limits for what this does and does not test.

**Ownership loops to review.** 389 loops of companies that own each other through OWNS edges on 759 companies: 362 pairs (A owns B and B owns A), 272 of them with a lower bound of 50% or more both ways, and 27 three-company loops (14 at 50% or more on every link). 0 loops have a member with a strong sanctions listing. 5 of 5 loops in a frozen sample still stand on the live Companies House pages. Script: `scripts/ownership_rings.py` (statement `queries/ownership_rings.cypher`). Output: `results/ownership_rings.txt`, `results/ownership_rings.tsv`. Live check: `scripts/rings_handcheck_live.py`, set `evals/rings_live_set.csv`, output `results/rings_handcheck_live.txt`. See "Ownership loops to review".

**Site checks.** Lighthouse on the live site, mobile emulation: `/` scores 98 performance, 100 accessibility, 100 best practices, 100 SEO; `/screen/01544410` scores 97, 100, 100, 100 (`results/lighthouse.txt`, a local `npx lighthouse` run; the file records the settings). The browser interaction check passes with 0 failures (`web/scripts/interaction_check.mjs`, `results/web_interaction_check_live.txt`), and unknown addresses return 404 (`web/scripts/status_check.sh`, `results/web_status_codes.txt`).

**One graph, two laws.** Of the 42 companies with a verdict under either regime when only company blockers are used, 25 are OFAC-blocked and not owned or controlled under the UK test, 3 are both, and 4 are UK-only. When people whose name and birth month and year match a list entry also count as blockers, 63 companies have a verdict: 35 OFAC only, 9 both, 4 UK only, and 15 more are possibly blocked by OFAC. With every person lead counted, as the memo does, it is 64 companies, 44 of them blocked by OFAC. On the earlier store, before the date-of-birth step dropped name-only leads, it was 187 companies and 91 blocked (`results/rebuild_diff.txt`). Script: `scripts/sanctions_verdicts.py`. Output: `results/sanctions_verdict_counts.txt`, `results/sanctions_verdicts.tsv`.

**INCOMPLETE.** 384,404 of 1,011,235 companies (38.01%) carry the label. 258,537 (25.57%) have a branch within 4 hops that ends at an owner with no ownership record: 88,286 at a company outside the UK register data and 171,824 at a UK company with no PSC record (a company can have both). The other 125,867 have no owner and no register statement. Script: `scripts/incomplete_counts.py` (statement `queries/incomplete_branches.cypher`). Output: `results/incomplete_counts.txt`.

**One designation away.** 730,092 of 1,011,235 companies (72.20%) have at least one party whose designation alone would put them at a confirmed 50% or more; 315,107 have at least 2. This share is high because any parent with 50% or more counts. It is a lower bound, not a risk score (see Limits). Script: `scripts/one_away_counts.py` (statement `queries/one_designation_away.cypher`). Output: `results/one_away_counts.txt`.

**Verdict badge.** 5 of 5 example memos pass the badge check: the image is 24 px high, its text names the company and both rulings, INCOMPLETE appears only when the memo says so, and the copied Markdown and HTML link to the memo. Script: `web/scripts/badge_check.mjs`. Output: `results/badge_check.txt`.

**Independent walk.** A plain Python walk over the raw PSC zips agrees with the store on the OFAC 50% aggregate for 364 of 364 companies. See "Independent implementation check". Output: `results/independent_walk.txt`.

**Sanctions join.** 46 of 91 UK company numbers parsed from SDN entries are found in Companies House and joined by exact number; 45 are not in it and are counted, not joined. Script: `scripts/build_graph.py`. Output: `results/sanctions_join_counts.txt`.

**Web parity.** The page's memos match `scripts/memo.py` on the full store for 200 of 200 random companies and 64 of 64 screened companies (those with an OFAC or UK verdict), on https://trylinkmap.vercel.app and locally. Script: `scripts/web_api_parity.py`. Output: `results/web_api_parity.txt`, local run `results/web_api_parity_local.txt`.

**Name search.** Script: `scripts/time_search.py`. Output: `results/search_timing.txt` (see Limits for the wall time). 'selvic shipping' takes a median 1,031 ms of query time and 4,623 ms wall.

**Rebuild diff.** `scripts/rebuild_diff.py` compares every number before and after the store was rebuilt with person matching and ceased owners: `results/rebuild_diff.txt`.

## Any company on the web

https://trylinkmap.vercel.app opens any of the 1,011,235 companies. The site (`web/`: React, TypeScript, Vite, Tailwind) holds no server code. Every route is prerendered with its own title, description, canonical link and structured data, plus `/sitemap.xml`, `/robots.txt` and `/llms.txt`. `scripts/build_shards.py` cuts the store into 204 closure shards of 5,000 companies each (median 364,860 bytes) and 103 name files (10,327,588 bytes in all), 307 files and 81,013,143 bytes (`results/shard_stats.txt`). To open a company the page fetches one shard, cuts out the company's upstream ownership closure (up to 6 hops), loads it into a fresh `@relate/relate-wasm` store in the tab and runs the memo Cypher there. Memos opened this way: median 163 ms from click to data once the engine is loaded, memo statements in WASM median 7.0 ms; the first memo after a cold load took 4,053 ms (`results/web_api_timing.txt`, headless Chromium, `scripts/web_api_parity.py`).

Parity with the CLI is checked by comparing screening values, not sentences: owners with bands, verdicts, chains, witness counts, OFAC and UK rows, flags and control paths. 200 of 200 random companies and 64 of 64 screened companies match (`results/web_api_parity.txt`).

**Why a Vercel function failed.** The first design ran `relate` and `linkmap.rl` in a Vercel Python function. It was killed for running out of memory on 3 of 3 requests (14.8 to 16.7 s each), because the store loads fully into RAM, 2.6 GB at peak, and the Hobby plan gives 2 GB. Static shards need no memory beyond the browser's.

## Portfolio screening

`/portfolio` screens a list of up to 500 Companies House numbers in the browser. Paste them, drop a CSV with a `number` or `company_number` column, or press "Load 25 sample companies". Each company gets the OFAC and UK rulings, register flags and ownership loops, a link to its memo, and a Markdown or CSV report to download. The list is not uploaded and every Cypher statement runs in Relate compiled to WebAssembly.

Check (`web/scripts/portfolio_check.mjs`, `results/portfolio_check.txt`, seed 887, run 2 Dec 2026): 100 of 100 companies screened in the page give the same verdict as the command-line memo, with no mismatches and no page error. The whole batch took 1.6 s, median 16.4 ms per company, 76 shard fetches.

```
node web/scripts/portfolio_check.mjs
```

## Cypher console and tour on the memo

Every memo ends with a console (button "Open the console", anchor `#run-cypher`). It holds the exact statements behind the memo, editable, with `$number` and `$total` as parameters. It is read-only, has a 5 s limit and shows the first 200 rows. Ctrl or Cmd + Enter runs the statement. It runs against the graph loaded in the tab, so nothing leaves the browser.

The tour (`/screen/01544410?tour=1`, or "Take the tour" on the landing page) walks through the memo in six steps: the verdict, the ownership chain, the two laws, register flags, ownership loops and the console.

## Designation what-if: which companies would one designation block?

For any party in the store, LinkMap can answer: if this one party were designated, which companies would the OFAC 50 Percent Rule newly block? `scripts/what_if.py` works on a copy of the store inside one transaction. It sets `autocommit = False`, creates a `LISTED_AS` edge from the party to a new `Sanctioned` node, reruns `queries/ofac_50_all.cypher`, calls `rollback()`, then proves the store is unchanged: no what-if node is left and the screening rows equal those from before. The screening inside the transaction includes stakes held through other blockers.

`scripts/designation_impact.py` ranks every party by how many companies its designation alone would put at a confirmed 50% or more (lower bound). Install the driver with `pip install relate-db`.

```
pip install relate-db
python scripts/designation_impact.py
python scripts/what_if.py 07343707
python scripts/what_if.py 1017856 --person
python scripts/what_if_check.py
python scripts/what_if_handcheck.py
```

Top 5 (`results/designation_impact.txt`, full ranking in `results/designation_impact.tsv`):

| Rank | Party | Companies at confirmed 50% or more |
|---|---|---|
| 1 | HARKERS ASSOCIATES LIMITED (07343707) | 1233 |
| 2 | Pleasington Golf Club | 1217 |
| 3 | Mr Andrew Simon Davis | 1114 |
| 4 | SPECSAVERS UK HOLDINGS LIMITED (10837649) | 908 |
| 5 | CSC CORPORATE SERVICES (UK) LIMITED (10831084) | 826 |

Checks. The transaction agrees with the ranking for 8 of 8 top parties, each with a clean rollback (`scripts/what_if_check.py`, `results/what_if_check.txt`). A live hand-check took 3 reached companies for each of 3 top parties (seed 887, 10 requests to Companies House) and found 9 of 9 still showing every link as an active PSC at the store's share band (`scripts/what_if_handcheck.py`, `results/what_if_handcheck.txt`). Only 1 of the 9 goes through an intermediate company, and the `/filing` pages were not fetched.

Caveats. Large holding groups and corporate-services nominees top the list, so the ranking measures how much a party holds, not how likely a designation is. The result is a lead for analysts, not an accusation. The ranking counts ignore stakes held through other blockers; the transaction includes them.

**On the site.** `/what-if` shows the top 200 rows of `results/designation_impact.tsv` as a searchable table. Companies link to their memo (`/screen/<number>`). The page explains the method (a transaction on a copy of the store, rolled back) and shows the checks from `results/what_if_check.txt` and `results/what_if_handcheck.txt`: 8 of 8 top parties match the ranking with a clean rollback, and 9 of 9 sampled reached companies still show the designated party at its snapshot band on the live Companies House page. The table is generated, not typed: `node web/scripts/build_what_if_data.mjs` reads the TSV and the two check files and writes `web/src/data/what_if.json`.

## Person matching: name, birth month and year

A person is no longer matched to a list entry by name alone. Each listed individual's names and aliases are `ListedName` nodes with a 128-dimension hashed trigram vector and the list's dates of birth. `scripts/person_matching.py` runs Relate vector `SEARCH` from each listed name into a Person vector index filtered to the list's birth month, then keeps a candidate only when at least 2 name tokens agree and the PSC surname appears in the list name (cosine 0.8 or more). A date fixes the month when it is a full date, a month and year, or a range of 12 months or less. A person edge is `dob_match` when the register's birth month and year fall inside such a date, and is dropped when every list date excludes it.

Result (`results/person_matching.txt`, `scripts/person_matching_report.py`): OFAC person leads fell from 110 edges to 19, of which 15 are `dob_match` and 4 stay name-only. For the UK list, 46 edges fell to 12, of which 9 are `dob_match`. Most name leads were dropped: the list's dates of birth excluded the register's birth month and year for 95 OFAC and 40 UK edges. The vector search found 4 new OFAC and 6 new UK `dob_match` edges that the earlier name rule had missed. A hand-check set of 24 `dob_match` edges, seed 887, took 20 (`evals/person_match_set.csv`): the date of birth agreed for all 20 and the name for 19; the one flagged is a transliteration.

Wording: a `dob_match` is a **match to review**, shown as "name + DOB month/year match, to review". A name-only match stays a **lead**. Neither is an identity. A match to review is not a sanctions determination.

## Owners on the designation date

The register keeps ceased owners. `scripts/transfers.py` adds them as `OWNED` edges, 652 of them, for companies that are listed, owned by a listed party, or that had a listed owner (`results/ceased_edges_counts.txt`). UK designations carry their `designated_on` date, 5,764 of 5,764. The memo prints "Owners on the designation date" and `queries/post_designation_transfers.cypher` finds designated owners whose stake ceased after designation. Dates are UK only, because the OFAC files read here carry no designation date.

Result (`results/post_designation_transfers.txt`): 10 cases at any lag, 1 within 30 days, 2 within 90 and 180 days. Each is worded as a **divestment to review**, not an accusation: many divestments are legitimate and some are required. The case in the memo below is CEVA GROUND LOGISTICS UK LIMITED (01544410). JSC Russian Railways held 75-100% from 6 April 2016, was designated by the UK on 24 March 2022, and its stake ceased on 7 April 2022, 14 days later. CMA CGM S.A. was notified as the 75-100% owner on 6 April 2022. The live Companies House PSC pages confirm the dates for 9 of 9 cases in the frozen set (`evals/transfers_live_set.csv`, checked 2026-12-02). That check covers dates and PSC status only. It does not test whether a name-matched owner is the same entity as the list entry.

## A memo, as text

`python3 scripts/memo.py 01544410` (first lines; each line comes from a Cypher statement printed under "Cypher used"):

```
Ownership memo for company 01544410 (depth cap 4)
INCOMPLETE: the screen stops at 1 owner with no ownership record. A verdict of not blocked does not cover what sits behind
    Cma Cgm S.A. (562 024 422 RCS MARSEILLE): outside the UK register data (foreign or unresolved); 1 chain, nearest at 1 hop
Cma Cgm S.A. [Company] 75-100% verdict: confirmed  witness: 1 of 1204014
    Cma Cgm S.A. -> CEVA GROUND LOGISTICS UK LIMITED
      75-100% = 75-100%

Owners on the designation date (UK 'Date Designated'; stakes that ceased later are shown with their end date):
    Jsc Russian Railways designated 2022-03-24 (unique name match)
      Jsc Russian Railways 75-100% (notified 2016-04-06, ceased 2022-04-07)

Control paths (not multiplied, not part of the share):
    none

Ownership loops to review (companies that own each other round a loop through this company; many are legitimate group structures or register errors):
    none

Register flags (current PSC statements, super-secure records and exemptions):
    none

Sanctions screening (one graph, two regimes; match strength per blocker: registration number, name + DOB month/year match to review, or name lead):
OFAC: no stake held by a listed party through OWNS chains of up to 6 hops
UK: no UK-designated person holds more than 50% or controls this company

One designation away (leads to review, not findings): a single new designation of one of these parties would put this company at a confirmed 50% or more under the OFAC rule. What-if page: /what-if
    Cma Cgm S.A. (Company, 562 024 422 RCS MARSEILLE): 75% lower bound
```

The current owner is not sanctioned. The memo shows who owned the company on 24 March 2022, the day of designation, and that the stake ended 14 days later. The owner now is a French company with no UK register entry, so the memo says INCOMPLETE: nothing above CMA CGM S.A. was screened.

## Ownership loops to review

The "company ownership rings" of Michael Hunger's list, as a section of the memo. `queries/ownership_rings.cypher` finds companies that own each other through OWNS: A owns B and B owns A, or A owns B, B owns C and C owns A. A loop is listed once, from its lowest company number, and the memo shows the circular stake, the product of the stakes round the loop for the lower and the upper bounds.

Result (`results/ownership_rings.txt`): 389 loops on 759 companies. 362 are pairs, 272 of them with a lower bound of 50% or more both ways. 27 are three-company loops, 14 with 50% or more on every link. 0 loops have a member with a strong sanctions listing and 1 has a weak alias-name lead. 8 touch a company with a register flag. 249 have a trustee, nominee, custodian or employee-ownership-trust company among the members, by name.

These are loops to review, and many are legitimate. The first is JOHN LEWIS PARTNERSHIP PLC (00238937) and JOHN LEWIS PARTNERSHIP TRUST LIMITED (00481406), each shown with 75-100% of the other, a circular stake of 56.25-100%. A trust that holds a company's shares for its employees while the company funds the trust looks like this on the register. Other loops will be filing errors. The data cannot say which. The check on the live Companies House pages (`results/rings_handcheck_live.txt`, 5 of 5 loops, every link an Active PSC with the same band, 10 fetches, 2026-12-02) shows only that the register still says what the store says. The site opens the first loop as a chip: https://trylinkmap.vercel.app/screen/00238937.

## INCOMPLETE when the chain runs out

A chain can stop at an owner that has no ownership record: a foreign or unresolved company outside the UK register data, or a UK company with no PSC record. A verdict of not blocked says nothing about what sits behind that owner, so the memo opens with INCOMPLETE and names each such owner, with its chain count and the nearest hop. A company with no owner and no register statement about why is INCOMPLETE as well. The statement is `queries/incomplete_branches.cypher`; the site uses the same rule (`web/src/engine/incomplete.ts`). Counts are in Results.

## One designation away

The memo lists up to 5 parties whose designation alone would put the company at a confirmed 50% or more under the OFAC rule, through chains of up to 6 hops. It uses the same walk as `scripts/designation_impact.py`, and a company party in the top 200 shows its rank with a link to `/what-if`. The section is hidden when the company is already blocked or listed. Most entries are ordinary parent companies, so read it as "how exposed is this company to one more designation", not as a finding about any party. Statement: `queries/one_designation_away.cypher`.

## Verdict badge

Each memo on the site builds an SVG badge in the tab: the company number, the OFAC ruling, the UK ruling, and INCOMPLETE when it applies. Copy HTML, Copy Markdown and Download SVG buttons sit under it, and the snippets link back to `https://trylinkmap.vercel.app/screen/<number>`. The snippets carry the badge as a data URL, so it needs no server. GitHub strips inline data images from READMEs, so on GitHub download the SVG and commit it. Check: `web/scripts/badge_check.mjs`, output `results/badge_check.txt`.

## The Relate extension

LinkMap ships a `linkmap` importer for `relate run`. Install it from the release, point `RELATE_LOAD_CSV_DIR` at the folder that holds the extracted sources (`psc_N.tsv`, `company_names.csv`, `sanctions.csv`, `uk_designations.csv` and their id files), and run it into a new store:

```
relate extension install linkmap --github ashutosh887/linkmap@v1.0.0
RELATE_LOAD_CSV_DIR=$PWD/data/work relate run linkmap --database my.rl
relate clone my.rl linkmap.rl
```

`--max-companies N` builds a subset and `--keep-csv` keeps the staged CSVs. The files are in `extension/`; `scripts/build_extension.py` builds the archive. The run took 118 s to stage and wrote a 306.9 MB store that `relate clone` compacts. `scripts/extension_counts.py` compares it with the reference build in `results/extension_counts.txt`.

**What it does not do yet.** The extension runs the graph build only. It lacks the person-matching step (25,931 `ListedName` nodes, `match_strength`, the vector indexes, and dropping name-only edges: LISTED_AS stays 226 and UK_LISTED_AS 107, against 136 and 74 in `linkmap.rl`) and the ceased-owner step (652 `OWNED` edges, 21 extra Company nodes, 257 extra Person nodes, `designated_on`). The person step needs the store path, which an extension is never given; the ceased step reads files the extension does not stage. The verdict in `results/extension_counts.txt` against the final store is MISMATCH, with 8 differing lines. The `--github` install has not been tested from a public release.

## Neo4j: Browser, driver, push and pull

The same `linkmap.rl` opens in Neo4j's own tools. `relate serve` speaks Bolt, so Neo4j Browser and the official drivers connect to it without an export. The same steps, with the MCP setup and the three recorded agent questions, are the "Open in Neo4j or your agent" block on https://trylinkmap.vercel.app/how-it-works#open-in.

**Neo4j Browser.** Serve the store read-only and connect the hosted Browser:

```
relate serve --database ./linkmap.rl --read-only --bolt 7687 --auth neo4j:linkmap
```

Open https://browser.neo4j.io/?connectURL=bolt://neo4j@localhost:7687 and enter the password `linkmap`. In the Queries panel, press Upload and choose `scripts/bolt/linkmap_saved_queries.csv`. It adds a LinkMap folder with 16 saved queries: three graph pictures, three `:param number` setters, and the 10 statements in `queries/`. The CSV is Browser's own export format, written by `scripts/bolt/browser_saved_queries.py`. Steps: `scripts/bolt/browser_guide.md`. The screenshots come from `scripts/bolt/browser_shots.mjs`.

![The OFAC 50% path to Robinbest (02873779) in Neo4j Browser](assets/readme/neo4j-browser-50-percent-02873779.png)

![Saved query ofac_50 run for 02873779 in Neo4j Browser](assets/readme/neo4j-browser-saved-queries.png)

![The 25% chain to 32 Dental Care (07387595) in Neo4j Browser](assets/readme/neo4j-browser-chain-07387595.png)

![The designation of JSC Russian Railways and the owner of 01544410 in Neo4j Browser](assets/readme/neo4j-browser-designation-01544410.png)

**Driver.** `scripts/bolt/bolt_check.mjs` reads the store with the official `neo4j-driver` 6 over Bolt 5.4 (server agent Relate/1.5.0), counts the nodes and runs the designation query for 01544410 (`results/bolt_check.txt`).

**Push and pull.** `scripts/bolt/neo4j_roundtrip.py` pushes one case, the ownership closure of Robinbest (02873779), into Neo4j Community 2026.10.2 in Docker with `relate push`, pushes it again (0 created, 11 updated), pulls it back into a new store with `relate pull`, and runs the memo on both. Node and relationship counts match (2 Company, 1 Person, 3 Sanctioned, 3 LISTED_AS, 2 OWNS) and the memo verdicts are identical (`results/neo4j_roundtrip.txt`).

Caveats:

- `relate push` in Relate 1.5.0 sends `application/vnd.neo4j.query.v1.2`. Neo4j 5.26 and 2025.12 answer HTTP 415. Neo4j 2026.10 accepts it.
- Neo4j Community cannot store vector properties, so the script drops `name_vec` (read only by `scripts/person_matching.py`, never by a memo statement) from a temporary copy before pushing. `linkmap.rl` is untouched. Aura was not tried, so the push to Aura is untested.
- Chrome's Local Network Access check can block https://browser.neo4j.io from reaching `ws://localhost` until you allow it. The screenshot script turns the check off with Chromium flags.

## MCP worked questions

`relate serve` exposes the store over the Model Context Protocol, read-only, with no writer lease:

```
relate serve --mcp stdio --database ./linkmap.rl --read-only
```

Tools (Relate v1.5.0): `read_cypher` (arguments `statement`, `parameters`, `timeout_seconds`) and `get_schema`. Write and schema statements are rejected.

Client configuration. Use absolute paths; replace `/path/to/linkmap` with the clone location and `/Users/you` with your home directory.

Claude Desktop (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "linkmap": {
      "command": "/Users/you/.local/bin/relate",
      "args": ["serve", "--mcp", "stdio", "--database", "/path/to/linkmap/linkmap.rl", "--read-only"]
    }
  }
}
```

Kiro (`.kiro/settings/mcp.json` in the workspace, or `~/.kiro/settings/mcp.json`):

```json
{
  "mcpServers": {
    "linkmap": {
      "command": "/Users/you/.local/bin/relate",
      "args": ["serve", "--mcp", "stdio", "--database", "/path/to/linkmap/linkmap.rl", "--read-only"],
      "disabled": false
    }
  }
}
```

`python3 scripts/mcp_demo.py` reproduces the three questions below. It speaks JSON-RPC over stdio to `relate serve`, with no client library, and sends one `tools/call` to `read_cypher` per statement from `queries/`, with `$number` or `$q` as a parameter. The full request and response transcript is `results/mcp_questions.txt`.

**1. Does anyone cross 25% in company 00186222 only through a chain of companies, and how?**
Statements: `queries/threshold_25.cypher` and `queries/ownership_chains.cypher`, `number = "00186222"`. Answer: Mrs Francine Mary Meggett Jeffs holds 56.25-100% across 2 chains, verdict confirmed. The chains are Jeffs > LASERARCH PROPERTIES LIMITED > STONEWOOD SECURITIES LIMITED (75-100% x 50-75% = 37.5-75%) and Jeffs > ACEHART LIMITED > STONEWOOD SECURITIES LIMITED (75-100% x 25-50% = 18.75-50%). The target's own register page shows only the two companies.

**2. Company 01573317: is it blocked under OFAC's 50 Percent Rule, and is it owned or controlled under the UK regime?**
Statements: `queries/ofac_50.cypher` and `queries/uk_owned_or_controlled.cypher`, `number = "01573317"`. Answer: KALA PENSION TRUST LIMITED is blocked under OFAC at an aggregate of 75-100% through one chain from KALA LIMITED, which is matched to the SDN list by exact registration number. The UK query returns no row: no single designated person holds more than 50% or controls it. One graph, two answers.

**3. Which company is "selvic shipping", and what does its screening memo say?**
Statements: `queries/search_company.cypher` with `q = "selvic AND shipping"`, then `effective_ownership`, `ofac_50`, `uk_owned_or_controlled` and `psc_flags` for the top hit. Answer: the hit is 01295372, SELVIC SHIPPING SERVICES LIMITED. Mr Alexey Maximchuk owns 56.25-100% through one chain. OFAC returns no row. The UK query says owned and controlled through M9 LOGISTICS LIMITED, which holds voting rights over 50%. That company is matched to the UK list by name, not by registration number, so treat it as a lead.

**Recorded transcript.** `relate serve --mcp stdio --database ./linkmap.rl --read-only` exposes 2 tools, `read_cypher` and `get_schema`. A write attempt returns "Only MATCH queries are allowed for read-query". `results/mcp_transcript.txt` records three analyst questions with the exact tool calls and answers: a 25% threshold through a company chain (00186222), OFAC versus UK on 01573317, and a name search then memo for "selvic shipping". Run: `python3 scripts/mcp_transcript.py`.

## Ask your own coding agent

Relate ships an agent skill. `relate skill install` copies it into every coding agent it detects (`--agent NAME` targets one; `relate skill list` shows the install state). After that, ask your own coding agent about the store in plain language, for example: "Using linkmap.rl, who owns company 00186222 and does anyone cross 25%?" The agent writes Cypher against the store with `--read-only` and `--mode envelope`, binds values as parameters, and can use `queries/` as the reference statements. The same store is available to MCP clients through the configuration above.

`relate skill install [--agent NAME]` copies Relate's embedded skill bundle (SKILL.md plus 18 reference files, 135,910 bytes, version 1.5.0) into each detected agent's skills directory, for example `~/.claude/skills/relate`. `list` and `check` report state and drift, `remove` deletes only marker-owned directories. There is no dry-run flag. Tested with `HOME=/tmp/skillhome`; install, list, check ("up to date") and remove all worked.

## How it works

1. **Build.** `scripts/build_graph.py` reads the PSC snapshot, turns each statement of control into OWNS (with a share band) or CONTROLS (no share), and loads BasicCompanyData for names. `scripts/build_sanctions.py` and `scripts/build_uk_sanctions.py` add the OFAC and UK lists.
2. **Matching.** A company is joined to a list entry by exact registration number where the entry has one that exists in Companies House data. Otherwise it is joined by an exact normalised name with a single candidate, of at least two tokens, not through an alias alone. Weaker name matches stay in the store, marked weak, and are never used as blockers.
3. **Chains.** Up to 4 OWNS hops for ownership, 6 for the OFAC test, with no repeated node on a chain. Chain stakes multiply as intervals and sum per owner.
4. **Verdicts.** The 25% rule gives confirmed or possible. The OFAC test sums over all of a blocked person's chains and over blocked intermediaries, and caps at 100. The UK test counts a single designated person's own chains only, with a control limb for the right to appoint or remove directors, significant influence or control, or voting rights over 50%.
5. **Witness.** Each stake carries the counted `k of N` relationships that establish it, so the number can be re-run as one query.
6. **Register flags.** PSC statements such as "no registrable person" or "steps to find the PSC not completed", super-secure records and exemptions are Flag nodes shown on the memo (counts in `results/psc_flags_counts.txt`).
7. **Search.** A full-text index on `Company.name` finds the company; fixed Cypher takes over after that.
8. **Person matching.** Name and birth month and year, with Relate vector `SEARCH` (see "Person matching").
9. **Ceased owners.** `OWNED` edges and the UK designation date give the owners on the day of designation.

The browser page (`web/`) runs the same statements in the tab on a closure shard for the opened company, with no server and no keys.

## Independent implementation check

`scripts/independent_walk.py` re-computes the OFAC 50% aggregate in plain Python from the raw Companies House PSC snapshot (33 zips, current share-band records only), without the store's graph or any Cypher. The store supplies only the 72 company and 11 person strong listings, once. It uses the same convention as `scripts/ofac50.py`: product of share bands per chain, summed, 6 hops, capped at 100, chains stop at strongly listed parties.

It matches the store on 364 of 364 companies (300 seeded random plus the 64 sanctions-verdict companies), on all 59 companies with a blocker chain (lo and hi and chain count), and on the 59 companies at hi 50 or more (44 at lo 50 or more). Note: all 300 random companies have no blocker chain, so the 64 verdict companies carry the signal. Output: `results/independent_walk.txt`. Run: `python3 scripts/independent_walk.py` (about 70 seconds).

## Limits

- **Bands, not exact stakes.** The register publishes bands, so results are intervals. Confirmed uses lower bounds and is conservative; many results are possible only (68.4% in the hold-out).
- **Person matches are to review, never identities.** A person is matched to a list entry by name plus birth month and year (15 OFAC and 9 UK `dob_match` edges, `results/person_matching.txt`). 4 OFAC and 3 UK person edges stay name-only leads, because the list gives no usable date of birth (`results/ofac50_counts.txt`, `results/person_matching.txt`). Person identity inside the store is a normalised name plus birth year and month, so two people can collapse into one node and one person can split into two.
- **Designation dates are UK only.** The OFAC files read here carry no designation date, so "owners on the designation date" covers the UK list. Ceased stakes are kept only for companies tied to a listed party (652 `OWNED` edges); other companies show no history.
- **Exact-id company matches are matches.** A company matched by registration number is a match. A company matched by name is a lead. 45 of 91 SDN numbers and 5 of 16 UK numbers do not exist in Companies House data and are not joined (`results/sanctions_join_counts.txt`).
- **UK designated list licence.** The UK Sanctions List page says "All content is available under the Open Government Licence v3.0, except where otherwise stated" and gives no separate licence for the data files. OGL v3.0 is an assumption, not a statement from the publisher.
- **Browser search is name-prefix.** The page matches the start of a company name or its number ("bank sad" finds BANK SADERAT PLC, "saderat" does not). A button runs an opt-in search over every word in the names and downloads about 10 MB once (the 103 name files, 10,327,588 bytes). A full-text index over 1,011,235 names does not fit a static host.
- **CLI search is slow to start.** A two-term name search takes about 4.6 s wall (medians 4,623 to 4,682 ms for the matched terms in `results/search_timing.txt`, 9.4 s for unmatched terms, 12.5 s for search plus memo) because the full-text index is rebuilt each time the store opens. A memo by company number does not pay this.
- **The extension lacks person matching and ceased owners.** `relate run linkmap` builds the graph without those two steps (see "The Relate extension").
- **Store size.** 92.7 MB, under GitHub's 100 MB file limit and the 95 MB budget set for the rebuild.
- **The 20 of 20 live check is narrow.** The 20 chains start from 12 distinct owners, and 5 of them (JST Group, Renova Group, Nord Gold, Kingston Holding, DGD Investments) account for 13 of the 20, so it is mostly a handful of blockers. It tests ownership links only: that each PSC is Active on the live page with an unchanged band. It does not test whether an owner is the same entity as its sanctions-list entry. It is the only check against something outside the snapshot, and it covers 20 companies.
- **Hold-out is not independent.** The 158 of 500 comes from the same register as the declarations; a company that also declares its parent chain is the favourable case (`results/eval_results.txt`). The direct-only baseline scores 0% on the hold-out because the declared edge is removed, which is true by construction and says nothing about LinkMap.
- **Foreign owners end the chain.** A foreign parent has no register entry above it, so a chain stops there. 66,423 of the 460,100 corporate-only companies have no complete chain within 4 hops, and 154,565 more have chains that end at a company.
- **Snapshot.** Everything is as of 2026-12-01. The store is not updated.
- **Browsers.** The site was tested in headless Chromium only (`results/web_api_timing.txt`, `results/web_interaction_check_live.txt`): 4,053 ms from navigation to the first memo on a cold load, median 163 ms to open a company afterwards. Lighthouse scores (`results/lighthouse.txt`) are one mobile-emulation run each on two pages. Other browsers are untested.
- **One designation away is a lower bound, not a risk score.** It lists parties whose single designation would reach a confirmed 50%. Any parent with 50% or more counts, so it shows on 730,092 companies (72.20%, `results/one_away_counts.txt`). It says nothing about how likely a designation is, and no party is accused. The memo lists at most 5 parties; 155 companies have more.
- **INCOMPLETE marks where the screen stopped.** 384,404 companies (38.01%, `results/incomplete_counts.txt`) carry it. For 88,286 of them a branch ends at a company outside the UK register data, often a foreign parent. The label marks where the screen stopped. It does not mean anything is hidden.
- **Loops are not findings.** An ownership loop is a structure to review. The store cannot tell an employee trust from a filing error, and the live check covers 5 loops of 389.
- **Neo4j push is tested on one case.** The round trip covers the 02873779 closure on Neo4j Community in Docker. Whole-store push, Aura and vector properties are untested (see "Neo4j: Browser, driver, push and pull").
- **GitHub links.** The repository is private until it is made public for the submission, so links from the site to files on GitHub open only for signed-in collaborators until then.
- **Not legal advice.** A screening memo is a lead list for a compliance analyst. It is not a sanctions determination.

## Licences

- LinkMap code: MIT (`LICENSE`).
- Companies House data (PSC snapshot and BasicCompanyData): Open Government Licence v3.0. Contains public sector information licensed under the Open Government Licence v3.0.
- UK Sanctions List (FCDO): Open Government Licence v3.0 (assumed, see Limits).
- OFSI financial sanctions general guidance, quoted in part: Open Government Licence v3.0.
- OFAC SDN list: US government work, public domain.
- Relate is Apache-2.0.

Sources and links are in `data/LICENCES.md`.

## AI use

There is no language model in the product. Every memo line comes from a Cypher statement over the store, and the MCP server only runs read-only Cypher. AI coding assistants were used to build the project: writing and reviewing the scripts, queries, web page and this README. The measurements in Results come from the scripts and files named there.

## Relate telemetry

Relate collects anonymous usage metrics by default. To turn them off:

```
relate telemetry off
```

`relate telemetry status` prints the effective state and the layer that decided it.

## Licence

MIT. See `LICENSE`.
