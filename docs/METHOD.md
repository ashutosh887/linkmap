# LinkMap method

How LinkMap builds the screening memo, and what each section means. Back to the [README](../README.md).

## How it works

1. **Build.** `scripts/build_graph.py` reads the PSC snapshot and turns each statement of control into OWNS (with a band) or CONTROLS (no share). It loads BasicCompanyData for names. `scripts/build_sanctions.py` and `scripts/build_uk_sanctions.py` add the OFAC and UK lists.
2. **Matching.** LinkMap joins a company to a list entry by exact registration number when the entry quotes one that exists in Companies House data. Otherwise it needs an exact normalised name with a single candidate, of at least two words, and not through an alias alone. Weaker name matches stay in the store, marked weak, and never count as listed parties.
3. **Chains.** Up to 4 OWNS hops for ownership and 6 for the OFAC test, with no repeated node on a chain. For the 25% ownership test, chain stakes multiply as intervals and sum per owner. The sanctions tests do not multiply: a company that is itself blocked, or owned or controlled, passes on its own stakes in full (OFAC FAQ 401), checked by 18 hand-made cases in `tests/ofac_faq401_fixture` (`results/ofac_faq401_check.txt`).
4. **Verdicts.** The 25% rule gives confirmed or possible. The OFAC test sums over all chains from every listed party, including chains through listed intermediaries, and caps at 100. The UK test counts one designated person's own chains only, with a control limb for the right to appoint or remove directors, significant influence or control, or voting rights over 50%.
5. **Witness count.** Each stake carries `k of N`, the ownership relationships behind it out of all of them, so one query re-runs the number.
6. **Register flags.** PSC statements such as "no registrable person" or "steps to find the PSC not completed", super-secure records and exemptions are Flag nodes on the memo (counts in `results/psc_flags_counts.txt`).
7. **Search.** A full-text index on `Company.name` finds the company, and fixed Cypher takes over from there.
8. **Person matching.** Name plus birth month and year, with Relate vector `SEARCH` (see "Birth month and year cut OFAC person leads from 110 to 19").
9. **Ended stakes.** `OWNED` edges and the UK designation date give the owners on the day of designation.

The browser page (`web/`) runs the same statements in the tab on a shard for the opened company, with no server and no keys.

## A plain Python walk agrees with the store on 364 of 364 companies

`scripts/independent_walk.py` recomputes the OFAC 50% aggregate in plain Python from the raw Companies House PSC snapshot (33 zips, current share-band records only), with no graph and no Cypher. It takes only the 72 company and 11 person strong listings from the store, once. It follows the same convention as `scripts/ofac50.py` (OFAC FAQ 401): a company owned 50% or more by blocked parties is blocked and its stakes count in full, worked out as a fixpoint over the raw edges with no hop limit, capped at 100.

It matches the store on 364 of 364 companies (300 seeded random plus the 64 companies with a sanctions verdict), on all 59 companies with a stake held by a blocked party (lo, hi and the number of blocked owners), and on the 59 at hi 50 or more (44 at lo 50 or more). None of the 300 random companies has such a chain, so the 64 verdict companies carry the test. Output `results/independent_walk.txt`. Run `python3 scripts/independent_walk.py` (about 90 seconds).

## Any of 1,011,235 companies opens in the browser

https://trylinkmap.vercel.app opens any of the 1,011,235 companies. The site (`web/`, React, TypeScript, Vite, Tailwind) has no server code. Each route is prerendered with its own title, description, canonical link and structured data, plus `/sitemap.xml`, `/robots.txt` and `/llms.txt`. `scripts/build_shards.py` cuts the store into 204 shards of 5,000 companies each (median 391,488 bytes) and 103 name files (10,327,588 bytes), 307 files and 86,912,937 bytes in all (`results/shard_stats.txt`). To open a company the page fetches one shard, cuts out the company's upstream ownership (up to 7 hops), loads it into a fresh `@relate/relate-wasm` store in the tab and runs the memo Cypher there. Opening a company takes a median 63 ms from click to data once the engine is loaded, and the memo statements take a median 5.2 ms in WASM. The first memo after a cold load took 1,209 ms, with 316 ms to load the engine (`results/web_api_timing.txt`, headless Chromium).

`scripts/web_api_parity.py` compares screening values, not sentences: owners with bands, verdicts, chains, witness counts, the OFAC, UK and EU rows, GLEIF declared parents, flags and control paths. 200 of 200 random companies, 75 of 75 with an OFAC, UK or EU verdict and 759 of 759 in an ownership loop match (`results/web_api_parity.txt`).

**A Vercel function ran out of memory.** The first design ran `relate` and `linkmap.rl` in a Vercel Python function. Vercel killed it for running out of memory on 3 of 3 requests (14.8 to 16.7 s each), because the store loads fully into RAM, 2.6 GB at peak, and the Hobby plan gives 2 GB. Static shards need no memory beyond the browser's.

## What the memo shows

Each item is a section of the memo on the site and in `scripts/memo.py`.

- Owners at 25% or more through chains of up to 4 hops, each with its band, its chains and a witness count (`k of N` ownership relationships).
- OFAC, UK and EU verdicts side by side, with the chain and the match strength of each listed party, and a UN cell that reads "Not loaded" unless you added the list locally.
- Declared parents from GLEIF, marked when the PSC register does not show them.
- Owners on the designation date, and stakes that ended after a UK designation, as divestments to review.
- Control paths, register flags and ownership loops to review.
- INCOMPLETE when a chain stops at an owner with no ownership record. The memo names that owner. A verdict of not blocked does not cover what sits behind it.
- One designation away, up to 5 parties whose designation alone would put the company at a confirmed 50% or more. It is a lower bound, not a risk score.
- A verdict badge to embed, a Cypher console with the memo's statements, and a Markdown download.

Around the memo, `/portfolio` screens up to 500 numbers in the browser, `/what-if` ranks parties by what one designation would reach, and `/how-it-works` has an "Open in Neo4j or your agent" block with the Bolt and MCP steps.

![The LinkMap landing page with a real memo and real example companies](../assets/readme/linkmap-site-home.png)

[![The live screening memo for CEVA GROUND LOGISTICS UK LIMITED (01544410)](../assets/readme/linkmap-memo-01544410.png)](https://trylinkmap.vercel.app/screen/01544410)

*CEVA Ground Logistics UK (01544410), with the owner at designation and the date its stake ended. `web/scripts/readme_shots.mjs` takes these screenshots of the live pages at 1280 px wide.*

## A memo, as text

`python3 scripts/memo.py 01544410` prints this (first lines; each line comes from a Cypher statement printed under "Cypher used"):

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

The current owner is not listed. The memo shows who owned the company on 24 March 2022, the day of designation, and that the stake ended 14 days later. The owner now is a French company with no UK register entry, so the memo says INCOMPLETE: LinkMap screened nothing above CMA CGM S.A.

## Four regimes and declared parents

`scripts/memo.py` and the page screen each company under four rules from the same graph.

| Regime | Test | Aggregates holdings | Control counts | Statement |
|---|---|---|---|---|
| OFAC | 50% or more | yes | no | `queries/ofac_50.cypher` |
| UK (OFSI 4.1) | more than 50% held by one person | no | yes | `queries/uk_owned_or_controlled.cypher` |
| EU (Best Practices 11623/24, paras 63 to 64) | 50% or more | yes | yes | `queries/eu_owned_or_controlled.cypher` |
| UN | the EU test applied to UN-listed parties; the Security Council sets no percentage | yes | yes | `queries/un_owned_or_controlled.cypher` |

How indirect holdings count. OFAC (FAQ 401): a company owned 50% or more in aggregate by blocked parties is itself blocked, so its stakes count in full toward its subsidiaries' test, added to any other blocked owner's stakes; a company short of 50% passes on nothing. EU: the same, and a company the listed parties control also passes on its stakes. UK (OFSI 4.1, 4.1.4): each designated person on its own, counting in full the stakes of companies it holds more than 50% of or can appoint the board of, and never adding two designated persons together. `scripts/write_regime_queries.py` writes all four statements; `scripts/rule_fixture_check.py` runs them, and a plain-Python version (`scripts/ownership_rules.py`), against `tests/ofac_faq401_fixture/cases.json` (`results/ofac_faq401_check.txt`), and `scripts/rule_store_check.py` compares the two on the whole store (`results/rule_store_check.txt`).

- **EU list.** `scripts/build_eu_un_sanctions.py` parses the EU file into 1,798 entities, 4,505 persons and 30,929 name rows (`results/eu_un_sanctions_counts.txt`). `scripts/add_regimes.py` joins them to the store the way the UK join works: a UK registration number when the entry quotes one, otherwise an exact normalised name. It drops person leads whose birth year is more than 2 years from every listed year. That leaves 59 `EU_LISTED_AS` edges, 8 of them strong enough to count as listed parties (`results/regime_join_counts.txt`).
- **Foreign-address guard.** A company name match does not count when every address on the EU entry is outside the UK. Without the guard, ADMIRAL GROUP PLC, the UK insurer, would match "Admiral Group", an EU listing under the Ukraine programme, and every subsidiary would read as owned. 32 of 47 name-matched company edges carry `country_conflict`.
- **Petropavlovsk subsidiaries are EU only.** The EU lists Petropavlovsk PLC (04343841) by its UK registration number since 20 May 2025. OFAC and the UK list do not name it, so its UK subsidiaries, for example Aricom Treasury Uk Limited (06296371) at 75% to 100%, are owned or controlled under the EU test and have no verdict under the other three. No verdict is not a clearance, because the memo marks INCOMPLETE wherever a chain stops at an owner with no ownership record. 12 companies have an EU verdict and no OFAC or UK verdict, 7 of them counting listed companies only (`results/four_regime_counts.txt`).
- **UN list.** The UN terms of use forbid redistribution, so the committed store leaves the UN list out and the memo says so. `REGIMES=eu,un scripts/expand_store.sh` adds it locally: 1,008 entries, 10 edges, 1 listed party, and 2 companies owned or controlled, both through a common-name person lead (`results/regime_join_counts_with_un.txt`, `results/four_regime_counts_with_un.txt`).
- **Declared parents (GLEIF).** `scripts/add_gleif.py` loads the UK LEIs that have a GLEIF parent, and those parents: 11,282 `LegalEntity` nodes, 9,179 `HAS_LEI` and 14,671 `CONSOLIDATES` edges. Each edge records whether the PSC chain shows the parent. 3,108 UK companies have a declared parent that their PSC chain does not show, and 1,435 of the 1,786 absent parents sit outside Companies House (`results/gleif_layer_counts.txt`). GLEIF parents mean accounting consolidation with no percentage, so they never enter a sanctions test, and they do not extend an ownership chain into a foreign register. `queries/declared_parents.cypher` feeds the memo section.
- **Rebuild.** `scripts/expand_store.sh BASE OUT` runs all of the above on a copy of the base store and compacts it with `relate clone`. Two runs give the same counts in every results file.

## 389 ownership loops to review

This is the "company ownership rings" idea from Michael Hunger's list, as a memo section. `queries/ownership_rings.cypher` finds companies that own each other through OWNS: A owns B and B owns A, or A owns B, B owns C and C owns A. It lists each loop once, from its lowest company number, and the memo shows the circular stake, the product of the stakes round the loop for the lower and the upper bounds.

`results/ownership_rings.txt` counts 389 loops on 759 companies. 362 are pairs, 272 of them at a lower bound of 50% or more both ways. 27 are three-company loops, 14 at 50% or more on every link. No loop has a member with a strong sanctions listing, and 1 has a weak alias-name lead. 8 touch a company with a register flag. 249 have a trustee, nominee, custodian or employee-ownership-trust company among the members, by name.

Many of these loops are legitimate. The first is JOHN LEWIS PARTNERSHIP PLC (00238937) and JOHN LEWIS PARTNERSHIP TRUST LIMITED (00481406), each shown with 75-100% of the other, a circular stake of 56.25-100%. A trust that holds a company's shares for its employees while the company funds the trust looks like this on the register. Other loops will be filing errors, and the data cannot tell them apart. The check on the live Companies House pages (`results/rings_handcheck_live.txt`, 5 of 5 loops, every link an Active PSC with the same band, 10 fetches, 2026-12-02) shows only that the register still says what the store says. The site opens the first loop as a chip at https://trylinkmap.vercel.app/screen/00238937.

## INCOMPLETE when the chain runs out

A chain can stop within 6 hops, or at the 6-hop limit, at an owner with no ownership record: a foreign or unresolved company outside the UK register data, or a UK company with no PSC record. A verdict of not blocked says nothing about what sits behind that owner, so the memo opens with INCOMPLETE and names each such owner, with its chain count and the nearest hop. A company with no owner and no register statement explaining why is INCOMPLETE too. The statement is `queries/incomplete_branches.cypher`, and the site applies the same rule (`web/src/engine/incomplete.ts`). RESULTS.md has the counts.

## One designation away

The memo lists up to 5 parties whose designation alone would put the company at a confirmed 50% or more under the OFAC rule, through chains of up to 6 hops. It uses the same walk as `scripts/designation_impact.py`, and a company party in the top 200 shows its rank with a link to `/what-if`. The memo hides the section when the company is already blocked or listed. Most entries are ordinary parent companies, so read the section as how exposed this company is to one more designation, not as a finding about any party. Statement `queries/one_designation_away.cypher`.

## Birth month and year cut OFAC person leads from 110 to 19

Each listed individual's names and aliases are `ListedName` nodes with a 128-dimension hashed trigram vector and the list's dates of birth. `scripts/person_matching.py` runs Relate vector `SEARCH` from each listed name into a Person vector index filtered to the list's birth month. It keeps a candidate only when at least 2 name words agree and the PSC surname appears in the list name (cosine 0.8 or more). A list date fixes the month when it is a full date, a month and year, or a range of 12 months or less. A person edge is `dob_match` when the register's birth month and year fall inside such a date, and the script drops it when every list date excludes it.

`results/person_matching.txt` (`scripts/person_matching_report.py`) shows OFAC person leads falling from 110 edges to 19, of which 15 are `dob_match` and 4 stay name-only. For the UK list, 46 edges fell to 12, of which 9 are `dob_match`. The list's dates of birth excluded the register's birth month and year for 95 OFAC and 40 UK edges. The vector search found 4 new OFAC and 6 new UK `dob_match` edges that the earlier name rule had missed. A hand-check set of 24 `dob_match` edges, seed 887, took 20 (`evals/person_match_set.csv`). The date of birth agreed for all 20 and the name for 19, and the one flagged is a transliteration.

A `dob_match` is a match to review, shown as "name + DOB month/year match, to review". A name-only match stays a lead. Neither is an identity, and a match to review is not a sanctions determination.

## Owners on the designation date

The register keeps ended stakes. `scripts/transfers.py` adds 652 of them as `OWNED` edges, for companies that are listed, owned by a listed party, or that had a listed owner (`results/ceased_edges_counts.txt`). All 5,764 UK designations carry their `designated_on` date. The memo prints "Owners on the designation date", and `queries/post_designation_transfers.cypher` finds designated owners whose stake ended after designation. Dates are UK only, because the OFAC files LinkMap reads carry no designation date.

`results/post_designation_transfers.txt` counts 10 cases at any lag, 1 within 30 days, and 2 within 90 and within 180 days. The memo calls each a divestment to review, not an accusation, because many divestments are legitimate and some are required. The case in the memo above is CEVA GROUND LOGISTICS UK LIMITED (01544410). JSC Russian Railways held 75-100% from 6 April 2016, the UK designated it on 24 March 2022, and its stake ended on 7 April 2022, 14 days later. CMA CGM S.A. was notified as the 75-100% owner on 6 April 2022. The live Companies House PSC pages confirm the dates for 9 of 9 cases in the frozen set (`evals/transfers_live_set.csv`, checked 2026-12-02). That check covers dates and PSC status only. It does not test whether a name-matched owner is the same entity as the list entry.

## The designation what-if agrees with the ranking for 8 of 8 top parties

For any party in the store, LinkMap answers which companies the OFAC 50% rule would newly block if that one party were designated. `scripts/what_if.py` works on a copy of the store inside one transaction. It sets `autocommit = False`, creates a `LISTED_AS` edge from the party to a new `Sanctioned` node, reruns `queries/ofac_50_all.cypher` and calls `rollback()`. Then it checks the store is unchanged: no what-if node is left and the screening rows equal those from before. The screening inside the transaction includes stakes held through other listed parties.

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
| 1 | CSC FINANCIAL SERVICES HOLDINGS LIMITED (10763268) | 1708 |
| 2 | Pleasington Golf Club (registration number N/A, see below) | 1437 |
| 3 | Mr Andrew Simon Davis | 1265 |
| 4 | HARKERS ASSOCIATES LIMITED (07343707) | 1233 |
| 5 | Mr Douglas John David Perkins | 1100 |

Row 2 is not one golf club. The register files more than a thousand foreign owners under the registration number "N/A", and the committed store keys them on that number, so they merge into one node. `scripts/build_graph.py` now keys such owners on number, name and country of registration (`results/placeholder_owners.txt`); the committed store is rebuilt with it at the next store swap.

The transaction agrees with the ranking for 8 of 8 top parties, each with a clean rollback (`scripts/what_if_check.py`, `results/what_if_check.txt`). A live hand-check took 3 reached companies for each of 3 top parties (seed 887, 10 requests to Companies House) and found 9 of 9 still showing every link as an active PSC at the store's band (`scripts/what_if_handcheck.py`, `results/what_if_handcheck.txt`). Only 1 of the 9 goes through an intermediate company, and the check did not fetch the `/filing` pages.

Large holding groups and corporate-services nominees top the list, so the ranking measures how much a party holds, not how likely a designation is. The result is a lead for analysts, not an accusation. The ranking designates the party alone and ignores other listed parties; the transaction includes them.

`/what-if` on the site shows the top 200 rows of `results/designation_impact.tsv` as a searchable table, with each company linked to its memo (`/screen/<number>`). The page explains the method and shows the checks from `results/what_if_check.txt` and `results/what_if_handcheck.txt`. `node web/scripts/build_what_if_data.mjs` reads the TSV and the two check files and writes `web/src/data/what_if.json`, so nobody types the table by hand.

## Portfolio screening matches the CLI for 100 of 100 companies

`/portfolio` screens up to 500 Companies House numbers in the browser. Paste them, drop a CSV with a `number` or `company_number` column, or press "Load 25 sample companies". Each company gets the OFAC and UK rulings, register flags and ownership loops, a link to its memo, and a Markdown or CSV report to download. The page keeps the previous run in the browser and shows what changed. The list never leaves the browser, and every Cypher statement runs in Relate compiled to WebAssembly.

`web/scripts/portfolio_check.mjs` (`results/portfolio_check.txt`, seed 887) screened 100 companies in the page, and all 100 got the same verdict as the CLI memo, with no page error. The batch took 1.7 s, a median 17.5 ms per company, with 78 shard fetches.

```
node web/scripts/portfolio_check.mjs
```

## Cypher console and tour on the memo

Every memo ends with a console (button "Open the console", anchor `#run-cypher`). It holds the exact statements behind the memo, editable, with `$number` and `$total` as parameters. It is read-only, stops at 5 s and shows the first 200 rows. Ctrl or Cmd + Enter runs the statement against the graph loaded in the tab, so nothing leaves the browser.

The tour (`/screen/01544410?tour=1`, or "Take the tour" on the landing page) walks through the memo in six steps: the verdict, the ownership chain, the two laws, register flags, ownership loops and the console.

## Verdict badge

Each memo on the site builds an SVG badge in the tab with the company number, the OFAC ruling, the UK ruling, and INCOMPLETE when it applies. Copy HTML, Copy Markdown and Download SVG buttons sit under it, and the snippets link back to `https://trylinkmap.vercel.app/screen/<number>`. The snippets carry the badge as a data URL, so it needs no server. GitHub strips inline data images from READMEs, so on GitHub download the SVG and commit it. Check `web/scripts/badge_check.mjs`, output `results/badge_check.txt`.
