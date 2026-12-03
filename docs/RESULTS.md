# LinkMap results and limits

A script in `scripts/` writes each number below to `results/`. Back to the [README](../README.md).

## Results

**A list lookup finds 3 of the 28 companies blocked under the OFAC 50% rule through listed companies. LinkMap finds all 28, each with its chain.**
Script `scripts/ofac50.py`, output `results/ofac50_counts.txt` ("company-blockers-only confirmed (lo>=50): 28", "confirmed and directly listed: 3", "confirmed, blocked but on no list: 25"). The 28 reach a lower-bound aggregate of 50% or more. Another 10 are possibly blocked on the upper bound only. The listed parties here are companies matched to a list entry by registration number or by a strong name match.

**Of 500 frozen PSC declarations with the declared edge held out, LinkMap recovers 158 (31.6%) as confirmed through chains alone, and the other 342 as possible within the register's bands.**
Script `scripts/eval_run.py` (set built by `scripts/eval_build_set.py`), output `results/eval_results.txt` and `results/eval_results.json`. The computed band overlaps the declared band for 462 of 500 (92.4%), and LinkMap missed none. `evals/frozen_set.sha256` holds the frozen set's checksum. No query used the held-out edge.

**For 460,100 companies whose register page shows only corporate owners, LinkMap names a natural person at 25% or more, confirmed, for 124,042 (26.96%).** With possible matches it names one for 239,112 (51.97%). The register page names no person for any of these companies, which is how the population was chosen.
Script `scripts/usefulness.py`, output `results/usefulness.json` and `results/usefulness.txt`. A check of the batched statement against `queries/effective_ownership.cypher` on 300 companies found 0 mismatches.

**A full CLI screening memo runs 15 statements in 12.9 ms median** (min 12.0, max 16.8) over 50 random companies, seed 887. The 15 are 6 ownership statements (including the witness and INCOMPLETE branches) and 9 screening statements: register flags, OFAC, UK, EU, UN, designation-date owners, one designation away, declared parents and the loaded-lists check. The ownership loop statement is not timed. Counting N for the witness (1,204,014 ownership edges) takes 443.2 ms once per store, outside these figures.
Script `scripts/time_memos.py`, output `results/memo_timing.txt`.

**The store is 94.1 MB** (94,056,448 bytes, `ls -l linkmap.rl`, `results/store_info.json`). `scripts/build_graph.py` writes node and relationship counts to `results/graph_counts.txt`.

**20 of 20 checked chains still stand on the live Companies House pages**, checked on 2026-12-03 against the final store (`results/handcheck_live.txt` records the date). The 20 are seeded, frozen companies blocked through a listed company that no list names. Scripts `scripts/handcheck_live_select.py` and `scripts/handcheck_live_check.py`, output `results/handcheck_live.txt`, set checksum in `evals/handcheck_live_set.sha256`. Limits says what this tests.

**389 ownership loops to review on 759 companies.** 362 are pairs (A owns B and B owns A), 272 of them at a lower bound of 50% or more both ways. 27 are three-company loops, 14 of them at 50% or more on every link. No loop has a member with a strong sanctions listing. 5 of 5 loops in a frozen sample still stand on the live Companies House pages. Script `scripts/ownership_rings.py` (statement `queries/ownership_rings.cypher`), output `results/ownership_rings.txt` and `results/ownership_rings.tsv`. Live check `scripts/rings_handcheck_live.py`, set `evals/rings_live_set.csv`, output `results/rings_handcheck_live.txt`. [METHOD.md](METHOD.md) has the details.

**Lighthouse scores the live site 100 on all four categories.** Mobile emulation gives `/` and `/screen/06296371` 100 for performance, accessibility, best practices and SEO (`results/lighthouse.txt`, a local `npx lighthouse` run; the file records the settings). The browser interaction check passes with 0 failures on a local run of the site at 127.0.0.1 (`web/scripts/interaction_check.mjs`, `results/web_interaction_check_live.txt`), and unknown addresses return 404 (`web/scripts/status_check.sh`, `results/web_status_codes.txt`).

**One graph, two laws, 35 of 64 apart.** With every person lead counted, as the memo does, 64 companies have a verdict under OFAC or the UK test. 44 are blocked by OFAC, and 35 of those are not owned or controlled under the UK test. Counting listed companies only, 42 companies have a verdict: 25 OFAC blocked and not UK owned or controlled, 3 both, and 4 UK only. When people whose name and birth month and year match a list entry also count, 63 companies have a verdict: 35 OFAC only, 9 both, 4 UK only, and 15 more possibly blocked by OFAC. Script `scripts/sanctions_verdicts.py`, output `results/sanctions_verdict_counts.txt` and `results/sanctions_verdicts.tsv`.

**432,110 of 1,011,235 companies (42.73%) are INCOMPLETE.** 298,321 (29.50%) have a branch within 6 hops that ends at an owner with no ownership record, or at the 6-hop limit. 94,007 of those branches end at a company outside the UK register data. The root rule adds 133,882 more: 535 with an owner unknown or unconfirmed statement, 79,849 with only a control record and no ownership stake, and 53,498 with no owner and no register statement. Script `scripts/incomplete_counts.py` (statement `queries/incomplete_branches.cypher`), output `results/incomplete_counts.txt`. The CLI memo and the page agree on the label and on the One designation away section for 337 of 337 sampled companies (`scripts/incomplete_parity.py`, `results/incomplete_parity.txt`).

**732,920 of 1,011,235 companies (72.48%) are one designation away.** Each has at least one party whose designation alone would put it at a confirmed 50% or more, and 364,180 have at least 2. Any parent with 50% or more counts, which is why the share is high. It is a lower bound, not a risk score (see Limits). The memo hides the section for 51 companies that are already blocked or listed, so 732,869 memos show it. Script `scripts/one_away_counts.py` (statement `queries/one_designation_away.cypher`), output `results/one_away_counts.txt`.

**5 of 5 example memos pass the badge check.** The image is 24 px high, its text names the company and both rulings, INCOMPLETE appears only when the memo says so, and the copied Markdown and HTML link to the memo. Script `web/scripts/badge_check.mjs`, output `results/badge_check.txt`.

**A plain Python walk over the raw PSC zips agrees with the store on the OFAC 50% aggregate for 364 of 364 companies.** [METHOD.md](METHOD.md) describes it. Output `results/independent_walk.txt`.

**46 of 91 UK company numbers in SDN entries exist in Companies House**, and LinkMap joins them by exact number. It counts the other 45 without joining them. Script `scripts/build_graph.py`, output `results/sanctions_join_counts.txt`.

**Page memos match `scripts/memo.py` for 200 of 200 random companies, 75 of 75 with an OFAC, UK or EU verdict, and 759 of 759 in an ownership loop.** The comparison covers the EU row and the GLEIF declared parents, on https://trylinkmap.vercel.app and locally. Script `scripts/web_api_parity.py`, output `results/web_api_parity.txt`, local run `results/web_api_parity_local.txt`.

**Browser name search reaches recall@1 of 99.5% against 21.0% for prefix only**, on 200 queries, with hybrid prefix plus fuzzy search (`scripts/name_search_eval.mjs`, `results/name_search_eval.txt`). On a held-out seed it is 99.0% against 21.5%.

**CLI name search for "selvic shipping" takes a median 3,235 ms of query time and 14,724 ms wall.** Script `scripts/time_search.py`, output `results/search_timing.txt`. Limits explains the wall time.

**Rebuild diff.** `scripts/rebuild_diff.py` compares every number before and after the rebuild with person matching and ended stakes (`results/rebuild_diff.txt`). Before the date-of-birth step dropped name-only leads, 187 companies had a verdict and 91 were blocked.

**78 companies have a verdict under at least one of OFAC, UK and EU**, with every person lead counted: 44 OFAC blocked, 14 UK owned or controlled, 12 EU owned or controlled. No company is owned or controlled under all three. 12 are EU only, among them the UK subsidiaries of Petropavlovsk PLC, which the EU lists by its UK number. Script `scripts/four_regimes.py`, output `results/four_regime_counts.txt` and `results/four_regime_verdicts.tsv`.

**3,108 UK companies have a GLEIF declared parent that their PSC chain does not show within 8 hops.** Two GLEIF parents match an OFAC, UK or EU primary entity name, and both already sit in the PSC chain: BANK SADERAT IRAN, and ADMIRAL GROUP PLC against an unrelated EU listing. Script `scripts/add_gleif.py`, output `results/gleif_layer_counts.txt`.

## Limits

- **Ownership chains cover the UK register only.** A chain stops at the first foreign owner. The EU list and the GLEIF parents in the store do not extend it into other registers. `/entity` follows GLEIF consolidation, which has no percentages, so it says "control indicated" and never "blocked". Latvia has exact percentages (`docs/LV.md`) and is not in the committed store.
- **EU matching is as strict as the UK join, no stricter.** Only 2 EU entries quote a UK company number. Every other EU company match is an exact normalised name, guarded by the address check. Person matches are leads, and 1 EU person edge also agrees on birth month and year.
- **The UN rule is LinkMap's reading.** The Security Council sets no ownership percentage, so the UN column applies the EU test to UN-listed parties.
- **The page shows UN as not loaded.** The page shows OFAC, UK, EU and the GLEIF declared parents. The committed store leaves the UN list out, so the UN cell reads "Not loaded".
- **Bands, not exact stakes.** The register publishes bands, so results are intervals. Confirmed uses lower bounds and is conservative, and many results are possible only (68.4% in the hold-out).
- **Person matches are matches to review or leads, never identities.** LinkMap matches a person to a list entry by name plus birth month and year (15 OFAC and 9 UK `dob_match` edges, `results/person_matching.txt`). 4 OFAC and 3 UK person edges stay name-only leads because the list gives no usable date of birth (`results/ofac50_counts.txt`, `results/person_matching.txt`). Inside the store a person is a normalised name plus birth year and month, so two people can collapse into one node and one person can split into two.
- **Designation dates are UK only.** The OFAC files LinkMap reads carry no designation date, so "owners on the designation date" covers the UK list. The store keeps ended stakes only for companies tied to a listed party (652 `OWNED` edges), and other companies show no history.
- **Company matches by registration number are matches.** A company matched by name is a lead. 45 of 91 SDN numbers and 5 of 16 UK numbers do not exist in Companies House data, and LinkMap does not join them (`results/sanctions_join_counts.txt`).
- **UK Sanctions List licence.** The UK Sanctions List page says "All content is available under the Open Government Licence v3.0, except where otherwise stated" and gives no separate licence for the data files. OGL v3.0 is our assumption, not a statement from the publisher.
- **Browser search is hybrid.** The page matches a name prefix or a number first, then falls back to fuzzy matching (`results/name_search_eval.txt`). The names ship as 103 static files, 10,327,588 bytes in all (`results/shard_stats.txt`), because a full-text index over 1,011,235 names does not fit a static host.
- **CLI search is slow to start.** A two-word name search takes about 15 s wall (medians 14,724 ms and 15,242 ms for the two matched terms in `results/search_timing.txt`, 47,490 ms for an unmatched term, 163,188 ms for search plus memo) because Relate rebuilds the full-text index each time it opens the store. A memo by company number does not pay this.
- **The extension store is uncompacted.** `relate run linkmap` matches the reference build (verdict MATCH) but is 344.7 MB against 92.7 MB. INTEGRATIONS.md explains why under "The Relate extension".
- **Store size.** 94.1 MB, under GitHub's 100 MB file limit and the 95 MB budget set for the rebuild. The EU list and the GLEIF layer added 1.4 MB after `relate clone`. Before `relate clone` the build is about 150 MB (154,021,888 bytes for the local build with the UN list).
- **The 20 of 20 live check is narrow.** The 20 chains start from 12 distinct owners, and 5 of them (JST Group, Renova Group, Nord Gold, Kingston Holding, DGD Investments) account for 13 of the 20. It tests ownership links only: each PSC is Active on the live page with an unchanged band. It does not test whether an owner is the same entity as its sanctions list entry.
- **The hold-out is not independent.** The 158 of 500 comes from the same register as the declarations, and a company that also declares its parent chain is the favourable case (`results/eval_results.txt`). The direct-only baseline scores 0% because the test removes the declared edge. That is true by construction and says nothing about LinkMap.
- **Foreign owners end the chain.** A foreign parent has no register entry above it, so the chain stops there. 66,423 of the 460,100 corporate-only companies have no complete chain within 4 hops, and 154,565 more have chains that end at a company.
- **Snapshot, not real time.** Everything is as of 2026-12-01, and nothing updates the store.
- **Browsers.** We tested the site in headless Chromium only (`results/web_api_timing.txt`, `results/web_interaction_check_live.txt`). A cold load took 1,209 ms from navigation to the first memo, and opening a company afterwards takes a median 63 ms. Lighthouse (`results/lighthouse.txt`) is one mobile-emulation run on each of two pages. We have not tested other browsers.
- **One designation away is a lower bound, not a risk score.** It lists parties whose single designation would reach a confirmed 50%. Any parent with 50% or more counts, so it reaches 732,920 companies (72.48%, `results/one_away_counts.txt`). It says nothing about how likely a designation is, and it accuses no party. The memo lists at most 5 parties, and 26,061 companies have more.
- **INCOMPLETE marks where the screen stopped.** 432,110 companies (42.73%, `results/incomplete_counts.txt`) carry it. For 94,007 of them a branch ends at a company outside the UK register data, often a foreign parent. It does not mean anything is hidden.
- **Loops are not findings.** An ownership loop is a structure to review. The store cannot tell an employee trust from a filing error, and the live check covers 5 of 389 loops.
- **We tested Neo4j push on one case.** The round trip covers the 02873779 closure on Neo4j Community in Docker. Whole-store push, Aura and vector properties are untested (INTEGRATIONS.md).
- **No Neo4j endorsement.** Neo4j has not reviewed or endorsed LinkMap.
- **Not legal advice.** A screening memo is a lead list for a compliance analyst, not a sanctions determination.

## Checks for the agent pack, the console and the site

- 45 of 45 statements and recipes pass the Cypher gate, and it rejects 3 of 3 negative controls (`scripts/cypher_gate.py`, `results/cypher_gate.txt`).
- 10 of 10 recipes in `agent/SKILL.md` return the row counts they state (`scripts/agent_pack_check.py`, `results/agent_pack_check.txt`).
- Every console check passes, 0 fail (`web/scripts/console_check.mjs`, `results/console_check.txt`).
- The CLI and the page give identical INCOMPLETE results for 337 of 337 companies (`scripts/incomplete_parity.py`, `results/incomplete_parity.txt`).
- 64 of 64 repo paths and routes linked from the site exist (`web/scripts/link_check.mjs`, `results/web_link_check.txt`).
