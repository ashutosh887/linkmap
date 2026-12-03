# LinkMap method

How the memo is built and what each section means. Back to the [README](../README.md).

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

## Any company on the web

https://trylinkmap.vercel.app opens any of the 1,011,235 companies. The site (`web/`: React, TypeScript, Vite, Tailwind) holds no server code. Every route is prerendered with its own title, description, canonical link and structured data, plus `/sitemap.xml`, `/robots.txt` and `/llms.txt`. `scripts/build_shards.py` cuts the store into 204 closure shard files of 5,000 companies each (median 388,157 bytes) and 103 name files (10,327,588 bytes in all), 307 files and 85,895,449 bytes (`results/shard_stats.txt`). To open a company the page fetches one shard, cuts out the company's upstream ownership closure (up to 7 hops), loads it into a fresh `@relate/relate-wasm` store in the tab and runs the memo Cypher there. Memos opened this way: median 163 ms from click to data once the engine is loaded, memo statements in WASM median 5.1 ms; the first memo after a cold load took 1,867 ms, with the engine loaded in 549 ms (`results/web_api_timing.txt`, headless Chromium, `scripts/web_api_parity.py`).

Parity with the CLI is checked by comparing screening values, not sentences: owners with bands, verdicts, chains, witness counts, OFAC and UK rows, flags and control paths. 200 of 200 random companies, 64 of 64 screened companies and 759 of 759 companies in an ownership loop match (`results/web_api_parity.txt`).

**Why a Vercel function failed.** The first design ran `relate` and `linkmap.rl` in a Vercel Python function. It was killed for running out of memory on 3 of 3 requests (14.8 to 16.7 s each), because the store loads fully into RAM, 2.6 GB at peak, and the Hobby plan gives 2 GB. Static shards need no memory beyond the browser's.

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

![The LinkMap landing page with a real memo and real example companies](../assets/readme/linkmap-site-home.png)

[![The live screening memo for CEVA GROUND LOGISTICS UK LIMITED (01544410)](../assets/readme/linkmap-memo-01544410.png)](https://trylinkmap.vercel.app/screen/01544410)

*CEVA Ground Logistics UK (01544410): the owner at designation, and when its stake ended. Screenshots are the first screen of the live pages at 1280 px wide (`web/scripts/readme_shots.mjs`).*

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

## Four regimes and declared parents (CLI memo)

`scripts/memo.py` screens each company under four rules from the same graph. The site still shows OFAC and UK.

| Regime | Test | Aggregates holdings | Control counts | Statement |
|---|---|---|---|---|
| OFAC | 50% or more | yes | no | `queries/ofac_50.cypher` |
| UK (OFSI 4.1) | more than 50% held by one person | no | yes | `queries/uk_owned_or_controlled.cypher` |
| EU (Best Practices 11623/24, paras 63 to 64) | 50% or more | yes | yes | `queries/eu_owned_or_controlled.cypher` |
| UN | the EU test applied to UN-listed parties; the Security Council sets no percentage | yes | yes | `queries/un_owned_or_controlled.cypher` |

- **EU list.** `scripts/build_eu_un_sanctions.py` parses the EU file: 1,798 entities and 4,505 persons, 30,929 name rows (`results/eu_un_sanctions_counts.txt`). `scripts/add_regimes.py` joins them to the store the same way as the UK list: a UK registration number when the entry quotes one, otherwise an exact normalised name. Person leads whose birth year is more than 2 years from every listed year are dropped. 59 `EU_LISTED_AS` edges, 8 of them strong enough to block (`results/regime_join_counts.txt`).
- **Foreign-address guard.** A company name match does not block when every address on the EU entry is outside the UK. Without it, ADMIRAL GROUP PLC, the UK insurer, would match "Admiral Group", an EU listing under the Ukraine programme, and every subsidiary would read as owned. 32 of 47 name-matched company edges carry `country_conflict`.
- **What it finds.** The EU lists Petropavlovsk PLC (04343841) by its UK registration number since 20 May 2025. OFAC and the UK list do not name it, so its UK subsidiaries, for example Aricom Treasury Uk Limited (06296371) at 56.25% to 100%, are owned or controlled under the EU test and clear under the other three. 8 companies have an EU verdict and no OFAC or UK verdict, 5 of them with company blockers only (`results/four_regime_counts.txt`).
- **UN list.** The UN terms of use do not allow redistribution, so the committed store leaves the UN list out and the memo says so. `REGIMES=eu,un scripts/expand_store.sh` adds it locally: 1,008 entries, 10 edges, 1 blocker, 2 companies owned or controlled, both through a common-name person lead (`results/regime_join_counts_with_un.txt`, `results/four_regime_counts_with_un.txt`).
- **Declared parents (GLEIF).** `scripts/add_gleif.py` loads the UK LEIs that have a GLEIF parent and those parents: 11,282 `LegalEntity` nodes, 9,179 `HAS_LEI` and 14,671 `CONSOLIDATES` edges. Each edge records whether the PSC chain shows the parent. 3,108 UK companies have a declared parent that their PSC chain does not show, and 1,435 of the 1,786 absent parents are registered outside Companies House (`results/gleif_layer_counts.txt`). GLEIF parents are accounting consolidation with no percentage, so they never enter a sanctions test. `queries/declared_parents.cypher` feeds the memo section.
- **Rebuild.** `scripts/expand_store.sh BASE OUT` runs all of the above on a copy of the base store and compacts it with `relate clone`. Two runs give the same counts in every results file.

## Ownership loops to review

The "company ownership rings" of Michael Hunger's list, as a section of the memo. `queries/ownership_rings.cypher` finds companies that own each other through OWNS: A owns B and B owns A, or A owns B, B owns C and C owns A. A loop is listed once, from its lowest company number, and the memo shows the circular stake, the product of the stakes round the loop for the lower and the upper bounds.

Result (`results/ownership_rings.txt`): 389 loops on 759 companies. 362 are pairs, 272 of them with a lower bound of 50% or more both ways. 27 are three-company loops, 14 with 50% or more on every link. 0 loops have a member with a strong sanctions listing and 1 has a weak alias-name lead. 8 touch a company with a register flag. 249 have a trustee, nominee, custodian or employee-ownership-trust company among the members, by name.

These are loops to review, and many are legitimate. The first is JOHN LEWIS PARTNERSHIP PLC (00238937) and JOHN LEWIS PARTNERSHIP TRUST LIMITED (00481406), each shown with 75-100% of the other, a circular stake of 56.25-100%. A trust that holds a company's shares for its employees while the company funds the trust looks like this on the register. Other loops will be filing errors. The data cannot say which. The check on the live Companies House pages (`results/rings_handcheck_live.txt`, 5 of 5 loops, every link an Active PSC with the same band, 10 fetches, 2026-12-02) shows only that the register still says what the store says. The site opens the first loop as a chip: https://trylinkmap.vercel.app/screen/00238937.

## INCOMPLETE when the chain runs out

A chain can stop at an owner that has no ownership record, within 6 hops or at the 6-hop limit: a foreign or unresolved company outside the UK register data, or a UK company with no PSC record. A verdict of not blocked says nothing about what sits behind that owner, so the memo opens with INCOMPLETE and names each such owner, with its chain count and the nearest hop. A company with no owner and no register statement about why is INCOMPLETE as well. The statement is `queries/incomplete_branches.cypher`; the site uses the same rule (`web/src/engine/incomplete.ts`). Counts are in Results.

## One designation away

The memo lists up to 5 parties whose designation alone would put the company at a confirmed 50% or more under the OFAC rule, through chains of up to 6 hops. It uses the same walk as `scripts/designation_impact.py`, and a company party in the top 200 shows its rank with a link to `/what-if`. The section is hidden when the company is already blocked or listed. Most entries are ordinary parent companies, so read it as "how exposed is this company to one more designation", not as a finding about any party. Statement: `queries/one_designation_away.cypher`.

## Person matching: name, birth month and year

A person is no longer matched to a list entry by name alone. Each listed individual's names and aliases are `ListedName` nodes with a 128-dimension hashed trigram vector and the list's dates of birth. `scripts/person_matching.py` runs Relate vector `SEARCH` from each listed name into a Person vector index filtered to the list's birth month, then keeps a candidate only when at least 2 name tokens agree and the PSC surname appears in the list name (cosine 0.8 or more). A date fixes the month when it is a full date, a month and year, or a range of 12 months or less. A person edge is `dob_match` when the register's birth month and year fall inside such a date, and is dropped when every list date excludes it.

Result (`results/person_matching.txt`, `scripts/person_matching_report.py`): OFAC person leads fell from 110 edges to 19, of which 15 are `dob_match` and 4 stay name-only. For the UK list, 46 edges fell to 12, of which 9 are `dob_match`. Most name leads were dropped: the list's dates of birth excluded the register's birth month and year for 95 OFAC and 40 UK edges. The vector search found 4 new OFAC and 6 new UK `dob_match` edges that the earlier name rule had missed. A hand-check set of 24 `dob_match` edges, seed 887, took 20 (`evals/person_match_set.csv`): the date of birth agreed for all 20 and the name for 19; the one flagged is a transliteration.

Wording: a `dob_match` is a **match to review**, shown as "name + DOB month/year match, to review". A name-only match stays a **lead**. Neither is an identity. A match to review is not a sanctions determination.

## Owners on the designation date

The register keeps ceased owners. `scripts/transfers.py` adds them as `OWNED` edges, 652 of them, for companies that are listed, owned by a listed party, or that had a listed owner (`results/ceased_edges_counts.txt`). UK designations carry their `designated_on` date, 5,764 of 5,764. The memo prints "Owners on the designation date" and `queries/post_designation_transfers.cypher` finds designated owners whose stake ceased after designation. Dates are UK only, because the OFAC files read here carry no designation date.

Result (`results/post_designation_transfers.txt`): 10 cases at any lag, 1 within 30 days, 2 within 90 and 180 days. Each is worded as a **divestment to review**, not an accusation: many divestments are legitimate and some are required. The case in the memo below is CEVA GROUND LOGISTICS UK LIMITED (01544410). JSC Russian Railways held 75-100% from 6 April 2016, was designated by the UK on 24 March 2022, and its stake ceased on 7 April 2022, 14 days later. CMA CGM S.A. was notified as the 75-100% owner on 6 April 2022. The live Companies House PSC pages confirm the dates for 9 of 9 cases in the frozen set (`evals/transfers_live_set.csv`, checked 2026-12-02). That check covers dates and PSC status only. It does not test whether a name-matched owner is the same entity as the list entry.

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

## Portfolio screening

`/portfolio` screens a list of up to 500 Companies House numbers in the browser. Paste them, drop a CSV with a `number` or `company_number` column, or press "Load 25 sample companies". Each company gets the OFAC and UK rulings, register flags and ownership loops, a link to its memo, and a Markdown or CSV report to download. The page remembers the previous run in the browser and shows what changed. The list is not uploaded and every Cypher statement runs in Relate compiled to WebAssembly.

Check (`web/scripts/portfolio_check.mjs`, `results/portfolio_check.txt`, seed 887): 100 of 100 companies screened in the page give the same verdict as the command-line memo, with no mismatches and no page error. The whole batch took 1.9 s, median 20.5 ms per company, 78 shard fetches.

```
node web/scripts/portfolio_check.mjs
```

## Cypher console and tour on the memo

Every memo ends with a console (button "Open the console", anchor `#run-cypher`). It holds the exact statements behind the memo, editable, with `$number` and `$total` as parameters. It is read-only, has a 5 s limit and shows the first 200 rows. Ctrl or Cmd + Enter runs the statement. It runs against the graph loaded in the tab, so nothing leaves the browser.

The tour (`/screen/01544410?tour=1`, or "Take the tour" on the landing page) walks through the memo in six steps: the verdict, the ownership chain, the two laws, register flags, ownership loops and the console.

## Verdict badge

Each memo on the site builds an SVG badge in the tab: the company number, the OFAC ruling, the UK ruling, and INCOMPLETE when it applies. Copy HTML, Copy Markdown and Download SVG buttons sit under it, and the snippets link back to `https://trylinkmap.vercel.app/screen/<number>`. The snippets carry the badge as a data URL, so it needs no server. GitHub strips inline data images from READMEs, so on GitHub download the SVG and commit it. Check: `web/scripts/badge_check.mjs`, output `results/badge_check.txt`.
