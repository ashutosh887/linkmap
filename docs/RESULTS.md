# LinkMap results and limits

Every number here comes from a script in `scripts/` and an output file in `results/`. Back to the [README](../README.md).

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

**The store is 94.1 MB** (94,056,448 bytes, `ls -l linkmap.rl`; `results/store_info.json`). Node and relationship counts: `scripts/build_graph.py`, output `results/graph_counts.txt`.

**20 of 20 checked chains still stand on the live Companies House pages**, checked on 2026-12-03 against the final store (dated in `results/handcheck_live.txt`). These are seeded, frozen company-blocked entities that no list names. Script: `scripts/handcheck_live_select.py` and `scripts/handcheck_live_check.py`. Output: `results/handcheck_live.txt`, set checksum in `evals/handcheck_live_set.sha256`. See Limits for what this does and does not test.

**Ownership loops to review.** 389 loops of companies that own each other through OWNS edges on 759 companies: 362 pairs (A owns B and B owns A), 272 of them with a lower bound of 50% or more both ways, and 27 three-company loops (14 at 50% or more on every link). 0 loops have a member with a strong sanctions listing. 5 of 5 loops in a frozen sample still stand on the live Companies House pages. Script: `scripts/ownership_rings.py` (statement `queries/ownership_rings.cypher`). Output: `results/ownership_rings.txt`, `results/ownership_rings.tsv`. Live check: `scripts/rings_handcheck_live.py`, set `evals/rings_live_set.csv`, output `results/rings_handcheck_live.txt`. See "Ownership loops to review".

**Site checks.** Lighthouse on the live site, mobile emulation: `/` scores 98 performance, 100 accessibility, 100 best practices, 100 SEO; `/screen/01544410` scores 97, 100, 100, 100 (`results/lighthouse.txt`, a local `npx lighthouse` run; the file records the settings). The browser interaction check passes with 0 failures on a local run of the site at 127.0.0.1 (`web/scripts/interaction_check.mjs`, `results/web_interaction_check_live.txt`), and unknown addresses return 404 (`web/scripts/status_check.sh`, `results/web_status_codes.txt`).

**One graph, two laws.** Of the 42 companies with a verdict under either regime when only company blockers are used, 25 are OFAC-blocked and not owned or controlled under the UK test, 3 are both, and 4 are UK-only. When people whose name and birth month and year match a list entry also count as blockers, 63 companies have a verdict: 35 OFAC only, 9 both, 4 UK only, and 15 more are possibly blocked by OFAC. With every person lead counted, as the memo does, it is 64 companies, 44 of them blocked by OFAC. On the earlier store, before the date-of-birth step dropped name-only leads, it was 187 companies and 91 blocked (`results/rebuild_diff.txt`). Script: `scripts/sanctions_verdicts.py`. Output: `results/sanctions_verdict_counts.txt`, `results/sanctions_verdicts.tsv`.

**INCOMPLETE.** 432,110 of 1,011,235 companies (42.73%) carry the label. 298,321 (29.50%) have a branch within 6 hops that ends at an owner with no ownership record, or at the 6-hop limit; 94,007 of those branches end at a company outside the UK register data. A further 133,882 are INCOMPLETE by the root rule: 535 with an owner unknown or unconfirmed statement, 79,849 with only a control record and no ownership stake, and 53,498 with no owner and no register statement. Script: `scripts/incomplete_counts.py` (statement `queries/incomplete_branches.cypher`). Output: `results/incomplete_counts.txt`. The CLI memo and the page agree on the label and on the One designation away section for 337 of 337 sampled companies (`scripts/incomplete_parity.py`, `results/incomplete_parity.txt`).

**One designation away.** 730,098 of 1,011,235 companies (72.20%) have at least one party whose designation alone would put them at a confirmed 50% or more; 315,103 have at least 2. This share is high because any parent with 50% or more counts. It is a lower bound, not a risk score (see Limits). Script: `scripts/one_away_counts.py` (statement `queries/one_designation_away.cypher`). Output: `results/one_away_counts.txt`.

**Verdict badge.** 5 of 5 example memos pass the badge check: the image is 24 px high, its text names the company and both rulings, INCOMPLETE appears only when the memo says so, and the copied Markdown and HTML link to the memo. Script: `web/scripts/badge_check.mjs`. Output: `results/badge_check.txt`.

**Independent walk.** A plain Python walk over the raw PSC zips agrees with the store on the OFAC 50% aggregate for 364 of 364 companies. See "Independent implementation check". Output: `results/independent_walk.txt`.

**Sanctions join.** 46 of 91 UK company numbers parsed from SDN entries are found in Companies House and joined by exact number; 45 are not in it and are counted, not joined. Script: `scripts/build_graph.py`. Output: `results/sanctions_join_counts.txt`.

**Web parity.** The page's memos match `scripts/memo.py` on the full store for 200 of 200 random companies, 64 of 64 screened companies (those with an OFAC or UK verdict) and 759 of 759 companies in an ownership loop, on https://trylinkmap.vercel.app and locally. Script: `scripts/web_api_parity.py`. Output: `results/web_api_parity.txt`, local run `results/web_api_parity_local.txt`.

**Browser name search.** Hybrid prefix plus fuzzy search reaches recall@1 of 99.5% against 21.0% for prefix only, on 200 queries (`scripts/name_search_eval.mjs`, `results/name_search_eval.txt`).

**CLI name search.** Script: `scripts/time_search.py`. Output: `results/search_timing.txt` (see Limits for the wall time). 'selvic shipping' takes a median 1,031 ms of query time and 4,623 ms wall.

**Rebuild diff.** `scripts/rebuild_diff.py` compares every number before and after the store was rebuilt with person matching and ceased owners: `results/rebuild_diff.txt`.

**Four regimes, one graph (CLI).** With every person lead counted, 75 companies have a verdict under at least one of OFAC, UK and EU: 44 OFAC-blocked, 14 UK owned or controlled, 8 EU owned or controlled. No company is settled under all three. 8 are EU only, among them the UK subsidiaries of Petropavlovsk PLC, which the EU lists by its UK number. Script: `scripts/four_regimes.py`. Output: `results/four_regime_counts.txt`, `results/four_regime_verdicts.tsv`.

**Declared parents the register does not show.** 3,108 UK companies in the store have a parent in GLEIF Level 2 that their PSC chain does not show within 8 hops. No GLEIF parent matches an OFAC, UK or EU primary entity name except two already in the PSC chain (BANK SADERAT IRAN, and ADMIRAL GROUP PLC against an unrelated EU listing). Script: `scripts/add_gleif.py`. Output: `results/gleif_layer_counts.txt`.

## Limits

- **EU and UN matching is as strict as the UK join, no stricter.** Only 2 EU entries quote a UK company number. All other EU company matches are exact normalised names, guarded by the address check. Person matches are name leads; 1 EU person edge also agrees on birth month and year.
- **The UN rule is LinkMap's reading.** The Security Council sets no ownership percentage. The UN column applies the EU test to UN-listed parties.
- **The page does not show EU, UN or GLEIF yet.** Shards are built from explicit labels, so the page still screens OFAC and UK.


- **Bands, not exact stakes.** The register publishes bands, so results are intervals. Confirmed uses lower bounds and is conservative; many results are possible only (68.4% in the hold-out).
- **Person matches are to review, never identities.** A person is matched to a list entry by name plus birth month and year (15 OFAC and 9 UK `dob_match` edges, `results/person_matching.txt`). 4 OFAC and 3 UK person edges stay name-only leads, because the list gives no usable date of birth (`results/ofac50_counts.txt`, `results/person_matching.txt`). Person identity inside the store is a normalised name plus birth year and month, so two people can collapse into one node and one person can split into two.
- **Designation dates are UK only.** The OFAC files read here carry no designation date, so "owners on the designation date" covers the UK list. Ceased stakes are kept only for companies tied to a listed party (652 `OWNED` edges); other companies show no history.
- **Exact-id company matches are matches.** A company matched by registration number is a match. A company matched by name is a lead. 45 of 91 SDN numbers and 5 of 16 UK numbers do not exist in Companies House data and are not joined (`results/sanctions_join_counts.txt`).
- **UK designated list licence.** The UK Sanctions List page says "All content is available under the Open Government Licence v3.0, except where otherwise stated" and gives no separate licence for the data files. OGL v3.0 is an assumption, not a statement from the publisher.
- **Browser search is name-prefix.** The page matches the start of a company name or its number ("bank sad" finds BANK SADERAT PLC, "saderat" does not). A button runs an opt-in search over every word in the names and downloads about 10 MB once (the 103 name files, 10,327,588 bytes). A full-text index over 1,011,235 names does not fit a static host.
- **CLI search is slow to start.** A two-term name search takes about 4.6 s wall (medians 4,623 to 4,682 ms for the matched terms in `results/search_timing.txt`, 9.4 s for unmatched terms, 12.5 s for search plus memo) because the full-text index is rebuilt each time the store opens. A memo by company number does not pay this.
- **The extension store is uncompacted.** `relate run linkmap` matches the reference build (verdict MATCH) but is 344.7 MB against 92.7 MB (see "The Relate extension").
- **Store size.** 94.1 MB, under GitHub's 100 MB file limit and the 95 MB budget set for the rebuild. The EU list and the GLEIF layer added 1.4 MB after `relate clone`; before `relate clone` the build is about 150 MB (154,021,888 bytes for the local build with the UN list).
- **The 20 of 20 live check is narrow.** The 20 chains start from 12 distinct owners, and 5 of them (JST Group, Renova Group, Nord Gold, Kingston Holding, DGD Investments) account for 13 of the 20, so it is mostly a handful of blockers. It tests ownership links only: that each PSC is Active on the live page with an unchanged band. It does not test whether an owner is the same entity as its sanctions-list entry. It is the only check against something outside the snapshot, and it covers 20 companies.
- **Hold-out is not independent.** The 158 of 500 comes from the same register as the declarations; a company that also declares its parent chain is the favourable case (`results/eval_results.txt`). The direct-only baseline scores 0% on the hold-out because the declared edge is removed, which is true by construction and says nothing about LinkMap.
- **Foreign owners end the chain.** A foreign parent has no register entry above it, so a chain stops there. 66,423 of the 460,100 corporate-only companies have no complete chain within 4 hops, and 154,565 more have chains that end at a company.
- **Snapshot.** Everything is as of 2026-12-01. The store is not updated.
- **Browsers.** The site was tested in headless Chromium only (`results/web_api_timing.txt`, `results/web_interaction_check_live.txt`): 1,867 ms from navigation to the first memo on a cold load, median 163 ms to open a company afterwards. Lighthouse scores (`results/lighthouse.txt`) are one mobile-emulation run each on two pages. Other browsers are untested.
- **One designation away is a lower bound, not a risk score.** It lists parties whose single designation would reach a confirmed 50%. Any parent with 50% or more counts, so it shows on 730,098 companies (72.20%, `results/one_away_counts.txt`). It says nothing about how likely a designation is, and no party is accused. The memo lists at most 5 parties; 155 companies have more.
- **INCOMPLETE marks where the screen stopped.** 432,110 companies (42.73%, `results/incomplete_counts.txt`) carry it. For 94,007 of them a branch ends at a company outside the UK register data, often a foreign parent. The label marks where the screen stopped. It does not mean anything is hidden.
- **Loops are not findings.** An ownership loop is a structure to review. The store cannot tell an employee trust from a filing error, and the live check covers 5 loops of 389.
- **Neo4j push is tested on one case.** The round trip covers the 02873779 closure on Neo4j Community in Docker. Whole-store push, Aura and vector properties are untested (see "Neo4j: Browser, driver, push and pull").
- **Not legal advice.** A screening memo is a lead list for a compliance analyst. It is not a sanctions determination.

## Checks added for the agent pack, the console and the site

- **Cypher gate:** 28 of 28 statements and recipes pass, and 3 of 3 negative controls are rejected (`scripts/cypher_gate.py`, `results/cypher_gate.txt`).
- **Agent pack:** 10 of 10 recipes in `agent/SKILL.md` return the row counts they state (`scripts/agent_pack_check.py`, `results/agent_pack_check.txt`).
- **Console:** every check passes and 0 fail (`web/scripts/console_check.mjs`, `results/console_check.txt`).
- **INCOMPLETE parity:** CLI and page identical for 337 of 337 companies (`scripts/incomplete_parity.py`, `results/incomplete_parity.txt`).
- **Links:** 59 of 59 repo paths and routes linked from the site exist (`web/scripts/link_check.mjs`, `results/web_link_check.txt`).
