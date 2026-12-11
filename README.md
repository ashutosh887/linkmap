# LinkMap

LinkMap tells a compliance analyst, a sanctions lawyer or a journalist who owns a company, through chains of other companies, and whether the US, UK or EU sanctions rules reach it when no list names it.

**Try it:** [trylinkmap.vercel.app](https://trylinkmap.vercel.app) in the browser with nothing to install, a [Codespace](https://codespaces.new/ashutosh887/linkmap?quickstart=1), or [`./setup.sh`](#setup-and-run) after a shallow clone. Judges: [five minutes](#five-minutes-for-judges), [each criterion](#where-each-criterion-is-answered), [/judges](https://trylinkmap.vercel.app/judges), the [demo video](https://www.youtube.com/watch?v=qVuFu-rUARc), the [Devpost entry](https://devpost.com/software/linkmap) and a [write-up of building it on Relate](https://www.ashutosh887.in/writing/how-i-built-a-sanctions-ownership-screen-for-uk-companies-with-relate-cypher-and-webassembly).

**The register page names a company. LinkMap names the person.** For 460,103 UK companies, the Companies House page lists only other companies as owners. LinkMap follows the ownership chains above them, in one Relate store of 1,014,829 companies, and names a person holding 25% or more, confirmed, for 124,085 of them (`scripts/usefulness.py`, `results/usefulness.txt`, `results/schema_counts.json`). The answer is a screening memo, and every line of it is a Cypher statement you can run again.

**Two hops, and the rules disagree.** [FORDSTAM DEVELOPMENTS LIMITED (11305710)](https://trylinkmap.vercel.app/screen/11305710) is on no list, and its register page names one owner, Fordstam Limited. Above Fordstam Limited is a person whose name and birth month and year match the UK and EU list entries for Roman Abramovich, holding 75-100%. So the UK and EU tests find Fordstam Developments owned or controlled. The US never listed him, so the OFAC rule does not block it (`results/sanctions_verdicts.tsv`, `results/four_regime_verdicts.tsv`). A name match is a lead to review, never an identity.

```mermaid
flowchart LR
  A["Mr Roman Abramovich<br/>name and birth month and year match<br/>the UK and EU entries, to review"] -->|"75-100%"| B["FORDSTAM LIMITED<br/>04784127, on no list"]
  B -->|"75-100%"| C["FORDSTAM DEVELOPMENTS LIMITED<br/>11305710, on no list"]
  C -.- V["held 56.25-100% through the chain<br/>OFAC: not blocked<br/>UK: owned or controlled<br/>EU: owned or controlled"]
```

**The UK list is not built to name them.** OFSI does not list a company because a designated person owns or controls it; the asset freeze covers it without a list entry. Since 2021, UK designations have reached 84 UK companies through their owners. The UK list has named 1 of them. The other 83 are still unnamed a median 4.4 years later, and 70 of those are still owned or controlled today (`scripts/list_catchup.py`, `results/list_catchup.txt`). 5 of the 83 are on the OFAC or EU list by registration number; for the rest, a screen of who owns each company is the way to find them.

**The three regimes give different answers for the same company.** 186 UK companies have a verdict under the OFAC, UK or EU rule, and all three reach only 3 of them: 84 are blocked under OFAC only, 21 under OFAC and the UK test, 44 under the UK test only, 11 under the EU test only, 7 under the UK and EU tests, 1 under OFAC and the EU test, and 3 under all three. The other 15 have only a possible verdict (`results/four_regime_counts.txt`). Fordstam Developments above is one of the 7 the UK and EU tests reach and OFAC does not.

[![The live screening memo for FORDSTAM DEVELOPMENTS LIMITED (11305710): owned or controlled under the UK and EU tests, two hops up through Fordstam Limited](assets/readme/linkmap-memo-11305710.png)](https://trylinkmap.vercel.app/screen/11305710)

Everything else is further down this page ([detail, by topic](#detail-by-topic)).

## Five minutes for judges

1. **Two hops, and the rules disagree.** Open [FORDSTAM DEVELOPMENTS LIMITED (11305710)](https://trylinkmap.vercel.app/screen/11305710). Its register page names only Fordstam Limited; LinkMap walks up to a person matched to Roman Abramovich's UK and EU entries. The UK and EU tests find it owned or controlled, and OFAC does not block it, because the US never listed him (`results/four_regime_verdicts.tsv`).
2. **A blocked company on no list.** Open [VOLGA-DNEPR UK LTD. (03818835)](https://trylinkmap.vercel.app/screen/03818835). It is on no OFAC, UK or EU list and still on the register, in administration, and its block rests on 2 stored records; set either one aside and the verdict falls below 50% (`results/support_set.txt`).
3. **Owners on the designation date.** Open [Chelsea Football Club Limited (01965149)](https://trylinkmap.vercel.app/screen/01965149). On 10 March 2022 the UK designations of that day reached 16 companies through their owners, Chelsea among them, and Chelsea is not owned or controlled today (`results/asof_replay.txt`).
4. **What one designation would reach.** Open [/what-if](https://trylinkmap.vercel.app/what-if) and find LLOYDS BANKING GROUP PLC. Its designation alone would put 510 companies at a confirmed 50% or more (`results/designation_impact.txt`).
5. **Every number and its file.** Open [/results](https://trylinkmap.vercel.app/results) for the 109 UK companies blocked under the OFAC 50% rule and every other count, each with the script and results file behind it (`results/ofac50_counts.txt`).

## Setup and run

**In the browser, with nothing to install.** Open [trylinkmap.vercel.app/screen/03818835](https://trylinkmap.vercel.app/screen/03818835). VOLGA-DNEPR UK LTD. is on no OFAC, UK or EU list and still on the register, in administration (`results/direct_owner_screen.txt`). A person whose name and birth month and year match the OFAC entry for Alexey Isaykin (SDN 50248) holds 75-100% of it, so the 50% rule blocks it and the UK test finds it owned or controlled (`results/support_set.txt`, `results/four_regime_verdicts.tsv`). A person match is a match to review, never an identity.

Search any of the 1,014,829 UK companies from the home page (`results/schema_counts.json`), or paste an LEI for a company elsewhere.

**In a cloud terminal, with nothing to install.** The container (`.devcontainer/`) installs Relate with the official script, opens the store and prints a first memo before the terminal appears, then lists the next commands, the MCP entry included. On 10 Dec the same container, built from a fresh shallow clone with the devcontainers CLI, installed Relate v1.6.0 and printed the demo memo in 525 s, image build included (`results/codespace_check.txt`). GitHub bills a codespace to the account that opens it.

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/ashutosh887/linkmap?quickstart=1)

**On your machine, one command after the clone.**

```
curl -sSfL https://relatedb.ai/install.sh | bash
git clone --depth 1 https://github.com/ashutosh887/linkmap.git && cd linkmap
./setup.sh 03818835
```

`setup.sh [company_number]` checks `relate` and `python3`, downloads `linkmap.rl` from CloudFront if it is missing and checks its sha256 against `results/store_info.json`, opens it read-only, prints the company count and then the memo for the number, or for the demo company in `facts/identity.json` (VOLGA-DNEPR UK LTD.) when none is given. On 10 Dec here, the shallow clone took 134 s and holds 327 MB, most of it the Latvian, Estonian, Slovak and global stores, and `./setup.sh` took 48 s, the UK store download included (`results/fresh_clone.txt`). You need `git`, `python3` and Relate. Node is only for the web checks, and `pip install relate-db` only for the what-if scripts.

**One Cypher statement, the whole chain.** After `./setup.sh`, this walks up to four ownership hops from Fordstam Developments to a person linked to a UK list entry (`scripts/two_hop_path.sh`, `results/two_hop_path.txt`):

```
relate --database ./linkmap.rl --read-only --mode table "MATCH p = (c:Company {number: '11305710'})<-[:OWNS*1..4]-(o:Person)-[:UK_LISTED_AS]->(d:UKDesignated) RETURN [n IN reverse(nodes(p))[1..] | n.name] AS chain, [r IN reverse(relationships(p))[1..] | toString(r.shares_lo) + '-' + toString(r.shares_hi) + '%'] AS stakes, d.name AS uk_list_entry"
```

```
| chain                                                                        | stakes                 | uk_list_entry                  |
| ["Mr Roman Abramovich", "FORDSTAM LIMITED", "FORDSTAM DEVELOPMENTS LIMITED"] | ["75-100%", "75-100%"] | "Roman Arkadyevich ABRAMOVICH" |
```

The `UK_LISTED_AS` edge is a name and birth month and year match, a lead to review. A list lookup on either company returns nothing; the edge two hops up is what the UK and EU tests act on.

The install script has given Relate v1.6.0 since 8 Dec. LinkMap was built on v1.5.0 and rechecked on v1.6.0 on 9 and 10 Dec. `python3 scripts/verify.py` holds 16 of 16 checks (`results/verify.txt`), `./setup.sh` prints the demo memo, and the live page and the CLI give the same memo for 200 of 200 sampled companies (`results/web_api_parity.txt`). The page's engine is `@relate/relate-wasm` 1.6.0 (`results/memo_plans.txt`, `results/console_guard_check.txt`), and Neo4j's JavaScript driver reads the store from `relate serve --bolt` on 1.6.0 (`results/bolt_check.txt`). The [CI run of 9 Dec](https://github.com/ashutosh887/linkmap/actions/runs/48254536105) installed v1.6.0 with that script and passed `store-smoke` and `explain-gate` on Ubuntu and Windows. The MCP transcript, the differential tests and the timings were recorded on v1.5.0. `./setup.sh`, the memo, the MCP server and the Bolt server open `linkmap.rl` with `--read-only`, so v1.6.0 never rewrites the store, and after the runs above its sha256 still equals `results/store_info.json` (`results/verify.txt`).

| Try | How |
|---|---|
| Chelsea FC: a stake held until after the UK designation by Fordstam Limited, whose owner matches Roman Abramovich's list entries | [Chelsea Football Club Limited](https://trylinkmap.vercel.app/screen/01965149) |
| Dyson: three companies up to Sir James Dyson, and a Singapore parent the register does not show | [Dyson Technology Limited](https://trylinkmap.vercel.app/screen/01959090) |
| Nord Gold: listed, and owned 50-75% by a listed person | [Nord Gold PLC](https://trylinkmap.vercel.app/screen/13287342) |
| Jaguar Land Rover: the register stops, GLEIF names Tata Motors | [Jaguar Land Rover Limited](https://trylinkmap.vercel.app/screen/01672070) |
| Ask what one new designation would reach | [/what-if](https://trylinkmap.vercel.app/what-if) |
| Screen a company outside the UK | `python3 scripts/global_memo.py 5299007PQV6X4DPL9Y20`, or `/entity/<LEI>` on the site |
| A Latvian, Estonian or Slovak company | [/lv/40103836713](https://trylinkmap.vercel.app/lv/40103836713), `/ee/<registry code>`, `/sk/<IČO>` |
| Find a company by name | `python3 scripts/search.py "selvic shipping" --pick 1` |
| Let an agent query the graph | [The Investigator and MCP](#the-investigator-and-mcp) |
| Open the store in Neo4j Browser | [Neo4j Browser](#neo4j-browser) |

## The OFAC 50% counts, stated plainly

- 109 UK companies are blocked under the OFAC 50% rule. 75 of them are on no list, so a list lookup finds 34 (`results/ofac50_counts.txt`). OpenSanctions holds 3 of the 75 on the OFAC SDN list under their own entries, which LinkMap's direct-listing match missed, so at least 72 are on no list (`results/incumbent_check.txt`). The listed party behind each of those 75 sits above it in the chain. It is a listed company or state body, or a person whose name and birth month and year match a list entry (`results/ofac50_counts.txt`).
- Of the 109, 28 are still on the Companies House register and 81 are dissolved, and 11 of the 28 on the register are on no list (`results/ofac50_counts.txt`, `scripts/register_status.py`). Of the 28 still on the register, 19 are active, 7 have a proposal to strike off, and 2 are in administration or liquidation (`results/direct_owner_screen.txt`).
- **What a direct-owner screen would catch.** A listed party is among the direct owners of 72 of those 75, so a screen of each company's direct owners would flag them too. The other 3 are found only through a chain of companies, and each of those chains runs through a middle company that has since been dissolved or converted, so those 3 rest on register records nobody updated (`scripts/direct_owner_screen.py`, `results/direct_owner_screen.txt`). The chain is what tells the screener whose stake to check; for the companies counted above, it is the only way to name the person (`results/usefulness.txt`).

**On matching people by name.** A person counts as a listed party only when the name and the birth month and year match a list entry and the nationality and residence on the register do not contradict it; 10 listed Person nodes failed that country check and count as leads only (`scripts/nationality_check.py`, `results/ofac50_counts.txt`). Of 19 kept matches checked by hand against the list text, 17 stand, 89.5% with a 95% interval of 69% to 97% (`scripts/hand_check_stats.py`, `results/hand_check_stats.txt`). With listed companies alone as blockers, 10 companies are blocked (`results/ofac50_counts.txt`). Each match is a lead to review, never an identity.



## More behind the headline

The 109 verdicts rest on 192 of the store's 1,396,346 relationships. All but 2 of the 109 have an ownership record or list match whose removal alone takes the aggregate below 50%, and for 8 companies there is exactly one. The 2 others, CREW DEVELOPMENT LIMITED (04651294) and Nord Gold SE (SE000102, since converted to Nord Gold PLC, itself listed), are held by several listed parties at once, so no single record unblocks them (`scripts/support_set.py`, `results/support_set.txt`, store hash unchanged before and after).

We checked them against the live sources. All 125 hops behind the 109 still match the Companies House register with the same share band, every one of the 109 chains is intact, and all 77 listed parties at the top of those chains are still listed. We fetched the register pages and the OFAC SDN list again on 10 Dec, the list last modified 9 Dec, and saved every page whole as receipts in `results/receipts/2026-12-10/` (`scripts/live_source_check.py`, `results/live_source_check.txt`). Each blocked company's memo page shows both checks for that company: how many records its block rests on, which of them would unblock it if removed alone, and when its chain was checked live (`web/scripts/build_proof_data.mjs` writes them from the two results files).

**An agent gets more answers right with the graph tools.** On 60 frozen questions, two models on Amazon Bedrock answered 59 and 58 right with LinkMap's eight graph tools. With a sanctions list search and the raw register rows, they answered 45 and 49. The arms differ in tools as well as data: the graph tools run the ownership rule, while the other arm has to work it out from rows, as a screener with a list lookup and the register would. The answer key comes from the raw register files, not from the graph (`results/agent_ab_summary_deepseek-v3.2.txt`, `results/agent_ab_summary_glm-5.txt`, every transcript in `results/agent_ab/`). [The A/B](#the-ab-one-model-with-and-without-linkmaps-graph-tools) has the method.

| On Amazon Bedrock, 60 questions | DeepSeek V3.2, with the graph | DeepSeek V3.2, without it | GLM-5, with the graph | GLM-5, without it |
|---|---|---|---|---|
| All 60 questions | **59** | 45 | **58** | 49 |
| 95% interval for all 60 (Wilson) | 91.1% to 99.7% | 62.8% to 84.2% | 88.6% to 99.1% | 70.1% to 89.4% |
| Sanctions verdicts two or more hops from a listed party (11) | 11 | 7 | 11 | 11 |
| What one designation would reach (7) | 6 | 2 | 5 | 2 |
| Declared parents from GLEIF (7) | 7 | 2 | 7 | 2 |
| Questions with no positive answer (18) | 18 | 17 | 17 | 17 |
| Answers citing a source | 60 | 51 | 58 | 51 |
| Tool calls | 180 | 225 | 131 | 249 |
| Input tokens, as the endpoint reported them | 639,025 | 503,721 | 404,274 | 359,852 |

The arms answered the same 60 questions, so each model is a paired test. With the graph, DeepSeek V3.2 got 14 questions right that it got wrong without it, and none the other way (exact McNemar p = 0.00012); GLM-5 got 10 against 1 (p = 0.012). In both models the graph arm made fewer tool calls and read more input tokens (`results/agent_ab_summary_deepseek-v3.2.txt`, `results/agent_ab_summary_glm-5.txt`). [`scripts/agent_ab_stats.py`](scripts/agent_ab_stats.py) computes the intervals and tests from the transcripts, with no model calls (`results/agent_ab_stats.txt`, which also covers each row of the table). The A/B ran on 9 Dec on today's store, and all 30 of its verdict questions have the same answer in the store as in the key (`scripts/agent_ab_rescore.py`, `results/agent_ab_rescore.txt`). With the graph, the lead is widest on what one designation would reach and on GLEIF parents; without it, GLM-5 still traced all 11 verdicts two or more hops out from the raw rows.

**The unedited MCP session.** [`results/mcp_transcript.txt`](results/mcp_transcript.txt) records an agent on `relate serve --mcp --read-only --safe` answering 4 analyst questions in its own Cypher, with every tool call and answer, and the write and the unbounded read that Relate refused.

**A forecast, timestamped before judging.** On 8 Dec LinkMap froze the 110 companies it finds blocked, or owned or controlled, through their ownership while no OFAC, UK or EU list names them: 20 in the UK, 3 in Latvia, 8 in Slovakia and 79 companies with an LEI under a listed GLEIF parent (`forecast/2026-12-08/forecast.tsv`). OpenTimestamps stamped the file, the list entries it was checked against and the manifest in Bitcoin (`.ots` files beside them), so nobody, us included, can change them after the fact. `python3 scripts/forecast_score.py` downloads today's lists and counts how many of the 110 a list has named since. The count is 0, from a run on the day of the freeze (`results/forecast_score.txt`).

Beyond the UK, LinkMap reads the Latvia, Estonia and Slovakia registers, with exact or deposit-based percentages. Elsewhere it covers companies with an LEI, through their declared GLEIF parents, without percentages. Across the four registers, 1,906,582 companies, the same rule finds 115 companies blocked: 109 in the UK, 2 in Latvia, 0 in Estonia and 4 in Slovakia; each of the 4 Slovak verdicts rests on a company name whose legal form differs from the list entry, so they are leads. Another 73 in Latvia, Estonia and Slovakia are blocked if a person matched by name alone is the listed person. The Estonian and Slovak data give no birth date for a person, and the Latvian data give one only in old-format personal codes, so each of the 73 is a lead to check (`scripts/four_register_headline.py`, `results/four_register_headline.txt`). This is not legal advice. Every line is a lead for an analyst to check.

## Where each criterion is answered

The same table, with a 60-second walkthrough, is at [trylinkmap.vercel.app/judges](https://trylinkmap.vercel.app/judges).

| Criterion | Where to look | One thing to run |
|---|---|---|
| Relate and connected context | Every answer is a path. The memo walks `OWNS*1..4` up to the people at the top, multiplies the bands along each chain, replays the UK test as of each designation date over ended stakes, and runs "what if this party were listed" in a rolled-back transaction. The relationships carry the verdict: the 109 rest on 192 stored relationships, and the page lets you set any of them aside ([One Cypher statement](#setup-and-run), `results/support_set.txt`). [How it uses Relate](#how-it-uses-relate) finds 30 of 31 Relate feature families in the code, each with its file and line (`results/relate_footprint.txt`). [Testing Relate itself](#testing-relate-itself) has the 5 issues we filed upstream. The maintainers merged fixes for all 5, and Relate v1.6.0 ships 3 of them (`results/relate_upstream.txt`). Every memo's console shows Relate's own EXPLAIN and PROFILE. [Against SQL](#against-sql) runs the same walk in SQLite and DuckDB and shows what SQL needed | `./scripts/two_hop_path.sh` |
| Functionality | The live page needs no install: open [trylinkmap.vercel.app/screen/03818835](https://trylinkmap.vercel.app/screen/03818835). The CLI prints the same memo, and so does a [Codespace](https://codespaces.new/ashutosh887/linkmap?quickstart=1) with nothing installed. Set any record aside and the verdict recomputes. An independent walk checks 19,642 controls and mutants of real ownership records. On 30 ownership cases written blind from the OFAC, OFSI and EU guidance, the rule code has 0 disagreements ([Blind rule test](#blind-rule-test)) | `./setup.sh 03818835` |
| Usefulness | For 124,085 UK companies whose register page names only companies, the chain names a person (`results/usefulness.txt`). The UK list has named 1 of the 84 companies its designations reached through owners since 2021 (`results/list_catchup.txt`). A list lookup misses 75 of the 109 OFAC-blocked companies (`results/ofac50_counts.txt`). [The A/B](#the-ab-one-model-with-and-without-linkmaps-graph-tools): an agent with and without LinkMap's graph tools | `python3 scripts/agent_ab_stats.py` |
| Documentation and reproducibility | [Reproduce](#reproduce). On every push CI reads 75 README statements against `results/` and fails on any disagreement | `python3 scripts/readme_numbers.py` |
| Creativity | [The three regimes](#the-three-regimes) disagree on the same company. [The designation what-if](#the-designation-what-if) asks what one new listing would reach | [trylinkmap.vercel.app/what-if](https://trylinkmap.vercel.app/what-if) |

## Use case

A compliance analyst, a sanctions lawyer or a journalist who has a company number or an LEI and needs a lead list, not a determination.

The Companies House page lists only the direct owners, often just another company, and someone follows the chain above it by hand. Three rules make that chain matter.

- Under the 25% rule of FATF and the UK PSC regime, a person with 50% of a company that holds 50% of the target is a beneficial owner of the target, and the target's register page does not name them ([FATF guidance](https://www.fatf-gafi.org/en/publications/Fatfrecommendations/Guidance-Beneficial-Ownership-Legal-Persons.html)).
- The OFAC 50% rule blocks a company that listed parties own 50% or more of in aggregate, directly or indirectly, even when no list names the company ([OFAC FAQ 401](https://ofac.treasury.gov/faqs/topic/1521)).
- The UK test differs. OFSI "would not simply aggregate different designated persons' holdings". Its limb is more than 50% held by one designated person, or control ([OFSI guidance](https://www.gov.uk/government/publications/financial-sanctions-general-guidance/uk-financial-sanctions-general-guidance), section 4.1.4). The EU test aggregates 50% or more and counts control (EU Best Practices, Council doc. 11623/24, paras 63 to 64).

The memo gives all three verdicts from the same graph, and they differ. Leaving the EU test aside, 175 companies have a verdict under OFAC or the UK test: 85 OFAC blocked and not owned or controlled under the UK test, 24 both, 51 UK only (48 not blocked by OFAC and 3 possibly blocked), and 15 possibly blocked by OFAC with no UK verdict. Counting listed companies only as blockers, 6 are OFAC blocked and not owned or controlled under the UK test (`results/sanctions_verdict_counts.txt`). Under the EU test, 11 UK companies are owned or controlled with no OFAC, UK or UN verdict (`results/four_regime_counts.txt`).

**Who pays for this.** Trade finance and payments compliance teams. A list lookup clears the 75 of 109 above, and a US bank that deals with one of them is still dealing with blocked property. LinkMap gives those teams the chain as a cited path they can file, and says INCOMPLETE where the register runs out. Next on the roadmap: a screening API with a webhook when a new designation reaches a company already screened (the `--read-only=live` check already shows a verdict change reach a reader in 238 ms), a payment-gate mode, and more registers.

The idea comes from judge Michael Hunger's [relate-ideas](https://github.com/jexp/relate-ideas) list, under "Investigate & Expose": "Company Ownership Rings" and "Sanctions & Supply-Chain Screening".

**Contest period and reuse.** Built for the Relate by Neo4j Hackathon. The first commit is dated 2026-12-01, after the 11 Nov start (`git log --reverse`). Everything in `scripts/`, `queries/`, `agent/`, `web/src/` and `extension/` was written for this entry during the contest period. Reused material is third-party only: Relate, `relate-db`, networkx, `neo4j-viz`, the packages in `web/package.json`, and the open data under [Data sources and licences](#data-sources-and-licences).

**Newly blocked since yesterday's lists.** `scripts/list_diff.py` answers the question in Michael Hunger's relate-ideas, which of my counterparties became exposed with this morning's list update: it diffs today's OFAC and UK lists against yesterday's and reruns the store's own screens in a rolled-back transaction. On 10 Dec, 33 OFAC changes since 9 Dec reach no party in the store and the UK list did not change, so no company is newly blocked (`results/list_diff.txt`). [The full section](#which-companies-are-newly-blocked-since-yesterdays-lists).

## How it uses Relate

**Footprint, checked in code.** `scripts/relate_footprint.py` searches LinkMap's tracked source, not this README or the page copy, for 31 Relate feature families and prints the file and line of the first use of each: 30 of 31 are used. The one not used is the Node client `@relate/relate`, because the browser runs the WASM build and the scripts use Python (`results/relate_footprint.txt`).

**Mode.** Single file. The store `linkmap.rl` is one file of 102,264,832 bytes (`results/store_info.json`); `./setup.sh` downloads it to the repo root from https://d1y65om90qxwqj.cloudfront.net/stores/linkmap.rl and checks its sha256, and every command opens it with `--read-only`. The other registers are single files in the repo: `linkmap-global.rl`, `linkmap-lv.rl`, `linkmap-ee.rl` and `linkmap-sk.rl`.

**Why this mode.** Cloning the repo and running `./setup.sh` gives a judge, an analyst or an agent the whole graph, with no server, no credentials, and no company name leaving the machine. A memo is a set of read-only statements, so one store with no writer lease is enough. The CLI and the Python driver open the same store, `relate serve` exposes it read-only over MCP, HTTP and Bolt, and `scripts/build_shards.py` cuts it into shards that the browser loads into the WASM build. The what-if writes inside a transaction on a copy and rolls back.

**What the graph models.** Who owns whom, and who is on which list. A person or company `OWNS` a company with the register's share band, or `CONTROLS` it without a share; an ended stake stays as `OWNED` with its dates. A company or person links to an OFAC, UK or EU list entry through `LISTED_AS`, `UK_LISTED_AS` or `EU_LISTED_AS`, and a company with an LEI to its declared GLEIF parents through `HAS_LEI` and `CONSOLIDATES`. The store holds 1,014,829 companies, 329,159 people and 1,029,922 `OWNS` relationships (`results/schema_counts.json`); [the full model](#what-the-graph-models) has every label and count.

[How LinkMap uses Relate](#how-linkmap-uses-relate), further down, lists every Relate feature LinkMap uses, each with the file that uses it and the results file that shows it working. It also has the graph model with its counts, the Relate limits LinkMap works around and the `linkmap` extension for `relate run`. The main ones:

- **In the browser.** The WASM build `@relate/relate-wasm` runs the memo, the console, the what-if and the portfolio in a module worker, on the upstream ownership of one company cut from the store (`web/src/engine/engine.worker.js`).
- **Cypher for the rules.** Variable-length and cyclic patterns, list comprehensions and `reduce` carry the OFAC 50% rule, the UK and EU tests, the GLEIF parent chains and the ownership loops (`queries/ofac_50.cypher`, `queries/uk_owned_or_controlled.cypher`).
- **Search.** A full-text index, a vector index for person matching, and hybrid `SEARCH ... COMBINE (...) USING WRRF` for company names: 96.0% top-1 on 200 queries against 88.0% for full-text alone (`results/hybrid_search_eval.txt`).
- **Relate's own plan.** Every memo console runs EXPLAIN and PROFILE, and an EXPLAIN gate plans every statement in `queries/` in CI and fails on a write ([EXPLAIN gate](#explain-gate)).
- **Agents.** `relate serve --mcp stdio --read-only --safe` lets an agent write its own Cypher, and the Investigator puts eight fixed Cypher files behind an MCP server ([The Investigator and MCP](#the-investigator-and-mcp)).
- **Neo4j tools.** `relate serve --bolt` opens the store in Neo4j Browser and the official drivers, and `relate push` and `relate pull` round-trip a closure through Neo4j Community ([Neo4j Browser, drivers, GDS and Aura](#neo4j-browser-drivers-gds-and-aura)).
- **Transactions.** The Python client `relate-db` runs the designation what-if inside a transaction and rolls it back every time (`scripts/what_if.py`).

**Upstream.** We filed 5 issues against Relate, each with a repro that needs no LinkMap data. The maintainers merged fixes for all 5 (#1286, #1288, #1426, #1488, relate-web#104), and Relate v1.6.0 ships 3 of them; the fifth, a docs fix, started as our diff and merged with us as co-author (`results/relate_upstream.txt`). Differential tests ran 657 statements on the Relate CLI, Relate WASM and Neo4j and found 13 Relate 1.5.0 issues that no docs page states and no open issue reports (`results/diff_summary.txt`). Both are under [Testing Relate itself](#testing-relate-itself).

## Where the data lives

The persistent store is `linkmap.rl` at the repo root: one Relate file of 102,264,832 bytes (`results/store_info.json`), downloaded by `./setup.sh` from https://d1y65om90qxwqj.cloudfront.net/stores/linkmap.rl and checked against that sha256, holding the UK ownership graph, the OFAC, UK and EU lists with their matches, the GLEIF parents and the public contract awards. `linkmap-global.rl` (LEI screening), `linkmap-lv.rl`, `linkmap-ee.rl` and `linkmap-sk.rl` sit beside it. Every command opens them with `--read-only`, so nothing a judge runs changes them. The site's shards and name files are cut from `linkmap.rl` by `scripts/build_shards.py` into `web/public/shards` and `web/public/names`, which are not in git. Raw downloads (`data/raw/`) and intermediate files (`data/work/`) stay out of git too; [Data sources and licences](#data-sources-and-licences) gives every source with its snapshot date and licence.

## How it is checked

A script in `scripts/` writes each number to `results/`, and each results file starts with the command that wrote it. [Results](#results), further down, lists every result with its file, and [How LinkMap is checked](#how-linkmap-is-checked) has each check in full.

- **One command.** After `./setup.sh`, `python3 scripts/verify.py` reruns 16 checks against your copy of the store and `results/`: the store's hash and counts, the 109 / 34 / 75 headline, the demo company, the blind and guidance fixtures and every README number. 16 of 16 hold, in about ten seconds (`results/verify.txt`). `--live` also reads the live site. [How](#every-claim-in-one-command).
- **Every checked number in this README.** CI runs `python3 scripts/readme_numbers.py`, which reads each claim against its results file and fails on any disagreement.
- **Every cheap check in about five minutes.** `PYTHON=python3 scripts/verify_all.sh` prints one PASS, FAIL or SKIP line per step and exits non-zero if any fails ([the steps](#reproduce)).
- **An independent walk.** Plain Python over the raw PSC snapshot, with no graph and no Cypher, agrees with the store on 475 of 475 companies (`results/independent_walk.txt`).
- **Mutants.** Relate and the independent walk agree on 19,618 of 19,642 controls and mutants of real ownership records; the other 24 sit deeper than the statement's 6 hops (`results/mutation_check.txt`).
- **The rules, from the guidance.** The rule code agrees with all 123 expected verdicts on 18 hand-made trees from OFAC, OFSI and EU guidance (`results/ofac_faq401_check.txt`), and has 0 disagreements over 174 expected verdicts on 30 cases written blind from that guidance (`results/blind_check.txt`).
- **Against SQL.** The same walk as recursive SQL in SQLite and DuckDB finds the same 109 blocked companies as Relate (`results/sql_baseline.txt`).
- **Page against CLI.** On today's store and the live site, page memos equal the CLI memo for 200 of 200 random companies, 186 of 186 with a verdict and 759 of 759 in an ownership loop (`results/web_api_parity.txt`).
- **Gates.** The Cypher gate passes 53 of 53 statements and recipes and rejects 3 of 3 negative controls (`results/cypher_gate.txt`).
- **CI.** `.github/workflows/ci.yml` runs the EXPLAIN gate and a store smoke test on Ubuntu and Windows on every push and the list-diff test on Ubuntu; `live.yml` checks the live site daily and `macos.yml` runs the same checks on macOS on request ([CI](#ci)).

## Detail, by topic

Everything below the licences table is the full detail, on this page, in this order:

| Section | What it holds |
|---|---|
| [How it works](#how-it-works) | How a memo is built, with the bands, the three regimes, INCOMPLETE, person matching, owners on the designation date, GLEIF parents, loops, the what-if and the browser |
| [Results](#results) | Every result with its script and file, the forecast and the comparison with OpenSanctions |
| [Registers and coverage](#registers-and-coverage) | The UK, Latvia, Estonia and Slovakia registers, companies with an LEI elsewhere, and the links across borders |
| [The Investigator and MCP](#the-investigator-and-mcp) | The Investigator's eight tools and raw MCP, with the client setup |
| [The A/B: one model with and without LinkMap's graph tools](#the-ab-one-model-with-and-without-linkmaps-graph-tools) | The A/B, one model with and without LinkMap's graph tools: its questions, answer key, citation check and how to rerun it |
| [Which companies are newly blocked since yesterday's lists](#which-companies-are-newly-blocked-since-yesterdays-lists) | A daily diff of the OFAC and UK lists, rerun through the store's own screens, with its test and limits |
| [Query without cloning](#query-without-cloning) | Open a store straight from its URL, timed for each store |
| [UK public contracts](#uk-public-contracts) | UK public contract awards joined to the store |
| [Neo4j Browser, drivers, GDS and Aura](#neo4j-browser-drivers-gds-and-aura) | Neo4j Browser, the drivers, HTTP, push and pull, graph algorithms and Aura |
| [How LinkMap uses Relate](#how-linkmap-uses-relate) | Every Relate feature in use, the graph model, the Relate limits worked around, the extension, and Testing Relate itself |
| [How LinkMap is checked](#how-linkmap-is-checked) | Against SQL, the blind rule test, the mutation test, the EXPLAIN and Cypher gates and CI |
| [Reproduce](#reproduce) | Rebuild and rerun everything, run the site locally, and the repo layout |
| [More limits](#more-limits) | The limits not listed below |
| [Licence notes](#licence-notes) | The licence text behind each source |

## Limits

- **Each register is screened in its own store.** A UK chain stops at the first foreign owner and the memo says INCOMPLETE. Outside the UK, `/entity` follows GLEIF consolidation, which has no percentages, so it can say "control indicated" and never "blocked". GLEIF covers firms that need an LEI, its parent data is self-reported, and many private groups file a reporting exception, which the memo shows. The cross-border join is a report, not one merged graph.
- **Bands, not exact stakes.** The UK register publishes bands, so results are intervals. Confirmed uses lower bounds and is conservative, and many results are possible only (68.4% of the 500 declarations in the hold-out test, where 500 declared owners have their declared stake removed and the chains must find them). Slovak percentages are deposit shares, which the articles of association can override.
- **Person matches are leads or matches to review, never identities.** In the UK a person is matched by name plus birth month and year: of the 181 listed persons in the store, 97 are `dob_match`, 59 stay name-only because the list gives no usable date of birth, 15 are set aside as common names and 10 because the countries disagree (`results/ofac50_counts.txt`). Inside the store a person is a normalised name plus birth year and month, so two people can collapse into one node and one person can split into two. In Estonia and Slovakia every person match rests on the name alone.
- **Company matches by registration number are matches; by name, leads.** 45 of 91 SDN numbers and 5 of 16 UK numbers do not exist in Companies House data, and LinkMap counts them without joining them (`results/sanctions_join_counts.txt`). EU matching is as strict as the UK join, no stricter.
- **UK Sanctions List licence.** The page gives no separate licence for the data files. Open Government Licence v3.0 is our assumption, not a statement from the publisher.
- **Snapshot, not real time.** The UK store is as of 2026-12-01, and nothing updates it.
- **INCOMPLETE marks where the screen stopped.** 434,370 companies carry it, 93,087 of them with a branch ending at a company outside the UK register data, often a foreign parent. It does not mean anything is hidden. 66,463 of the 460,103 corporate-only companies have no complete chain within 4 hops.
- **The hold-out is not independent.** The 158 of 500 comes from the same register as the declarations, and a company that also declares its parent chain is the favourable case. The direct-only baseline scores 0% because the test removes the declared edge; that is true by construction.
- **Six hops.** The OFAC 50% statement walks at most 6 OWNS hops and 8 rounds. In the mutation test, a listed party placed at the top of a deep group, or holding companies inserted below it, push companies past that bound, and the unbounded walk finds blocks the statement misses: all 24 disagreeing controls and mutants, and all 374 disagreeing boundary probes, match once the walk is cut to the same bound (`results/mutation_check.txt`). On the real register the bound changes nothing: the unbounded walk and the SQL fixpoint find the same 109 (`results/independent_walk.txt`, `results/sql_baseline.txt`).
- **No Neo4j endorsement.** Neo4j has not reviewed or endorsed LinkMap.
- **Not legal advice.** A memo is a lead list for a compliance analyst, not a sanctions determination.

The other limits are in [More limits](#more-limits), further down.

## Data sources and licences

LinkMap's code is under MIT (`LICENSE`), and Relate under Apache-2.0. Raw downloads stay out of git, and the stores are built from these sources.

| Source | Snapshot | Licence | Used in |
|---|---|---|---|
| [Companies House PSC snapshot](https://download.companieshouse.gov.uk/en_pscdata.html) (ownership, control, statements, super-secure records, exemptions) | 2026-12-01 | Open Government Licence v3.0 | `linkmap.rl` |
| [Companies House BasicCompanyData](https://download.companieshouse.gov.uk/en_output.html) (names, numbers, status) | December 2026 | Open Government Licence v3.0 | `linkmap.rl` |
| [OFAC SDN list](https://ofac.treasury.gov/sanctions-list-service) (`sdn.csv`, `alt.csv`, `add.csv`) | downloaded 2026-12-01 | US government work, public domain | every store |
| [UK Sanctions List (FCDO)](https://www.gov.uk/government/publications/the-uk-sanctions-list), XML | DateGenerated 01/12/2026 | Open Government Licence v3.0, assumed | every store |
| [OFSI financial sanctions general guidance](https://www.gov.uk/government/publications/financial-sanctions-general-guidance/uk-financial-sanctions-general-guidance), section 4, quoted in part | current page | Open Government Licence v3.0 | the UK test |
| [EU Consolidated Financial Sanctions File 1.1](https://webgate.ec.europa.eu/fsd/fsf/public/files/xmlFullSanctionsList_1_1/content?token=dG9rZW4tMjAxNw) | generated 2026-11-27 | European Commission reuse notice, [Decision 2011/833/EU](http://data.europa.eu/eli/dec/2011/833/oj) | every store |
| [EU Best Practices](https://data.consilium.europa.eu/doc/document/ST-11623-2024-INIT/en/pdf), Council doc. 11623/24, paras 63 and 64 | 3 July 2024 | Council document | the EU test |
| [UN Security Council Consolidated List](https://scsanctions.un.org/resources/xml/en/consolidated.xml) | generated 2026-12-03 | [UN terms of use](https://www.un.org/en/about-us/terms-of-use) forbid redistribution | local builds only |
| [GLEIF Golden Copy](https://goldencopy.gleif.org/), Level 1 and Level 2, and the [GLEIF API](https://api.gleif.org) | published 2026-12-02 | CC0 1.0 | `linkmap.rl`, `linkmap-global.rl` |
| Latvia Enterprise Register on data.gov.lv (`members`, `patiesie-labuma-guveji`, `uz`) | 2026-12-02 | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | `linkmap-lv.rl` |
| [Estonian e-Business Register open data](https://avaandmed.ariregister.rik.ee/en/downloading-open-data) | 2026-12-03 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/legalcode) | `linkmap-ee.rl` |
| Slovak Register of Legal Entities (RPO) bulk export | 2026-11-07 plus daily files to 2026-12-03 | CC BY 4.0 | `linkmap-sk.rl` |
| [Contracts Finder](https://www.contractsfinder.service.gov.uk/Published/Notices/OCDS/Search) and [Find a Tender](https://www.find-tender.service.gov.uk/Developer/Documentation) OCDS, via the OCP Data Registry ([128](https://data.open-contracting.org/en/publication/128), [41](https://data.open-contracting.org/en/publication/41)) | to 2026-12-03 | Open Government Licence v3.0 | `results/contracts_*` |
| [Open Ownership BODS bulk data](https://bods-data.openownership.org/) | 2025-03-11 | CC0 1.0 | evaluated, not used (`results/bods_evaluation.txt`) |

Contains public sector information licensed under the Open Government Licence v3.0. Attribution for Estonian data: Estonian e-Business Register (Registrite ja Infosüsteemide Keskus). Source of EU data: European Commission, Financial Sanctions Files.

The licence notes behind this table, with the text each publisher gives: [Licence notes](#licence-notes), further down.

## AI use

The product has no language model. Every memo line comes from a Cypher statement over the store, and both MCP servers run read-only Cypher only. The A/B calls models on Amazon Bedrock to measure an agent using the store; the server calls none. Two AI coding tools built the code and documentation. Kiro built the project until 3 Dec: the store builders, the Cypher queries, the scripts and the web app. Claude Code took over from 3 Dec: the 4 Dec store rebuild, the reruns of the results files, the edits to this README, and from 8 Dec the set-aside, the plan view, the /judges page, the SQL, mutation and citation checks and the CI gate. The owner reviewed and ran every result, and every number comes from the scripts and files named above.

## Relate telemetry

Relate collects anonymous usage metrics by default. Run `relate telemetry off` to turn them off, and `relate telemetry status` to see the current state. CI sets `DO_NOT_TRACK=1`.

---

# Full detail

## How it works

1. **Build.** `scripts/build_graph.py` reads the PSC snapshot and turns each statement of control into `OWNS` (with a band) or `CONTROLS` (no share). It loads BasicCompanyData for names. The store keeps every company on a corporate ownership record, as owner or owned, every company a list quotes by registration number, and every company held by a person whose name and birth month and year match an OFAC, UK or EU individual entry (a dropped middle name or patronymic still matches: Lada Firtash for Lada Pavlovna Firtash). A company owned only by people with no such match is left out (`results/sanctions_join_counts.txt`, `companies_held_by_a_listed_name`). `scripts/build_sanctions.py` and `scripts/build_uk_sanctions.py` add the OFAC and UK lists, and `scripts/expand_store.sh` adds the EU list and the GLEIF parents.
2. **Matching.** A company joins a list entry by exact registration number when the entry quotes one that exists in Companies House data. Otherwise it needs an exact normalised name with a single candidate, of at least two words, and not through an alias alone. A person counts only when the list's birth month and year also agree with the register and the name is not common in it; a person matched by name alone is a lead and never gives a verdict ([Person matching](#person-matching)). Weaker name matches stay in the store, marked weak, and never count as listed parties (`results/sanctions_weak_matches.txt`).
3. **Chains.** Up to 4 `OWNS` hops for ownership and 6 for the sanctions tests, with no repeated node on a chain.
4. **Verdicts.** The 25% rule gives confirmed or possible. The three sanctions rules follow, each from its own statement.
5. **Witness count.** Each stake carries `k of N`, the ownership relationships behind it out of all of them, so one query re-runs the number.
6. **Register flags.** PSC statements such as "no registrable person" or "steps to find the PSC not completed", super-secure records and exemptions are Flag nodes on the memo (`results/psc_flags_counts.txt`).
7. **Search.** A full-text index on `Company.name` finds the company, and fixed Cypher takes over from there.

### Bands

The register publishes stakes as bands (25-50%, 50-75%, 75-100%), so a chain's effective stake is an interval: the product of the lower bounds to the product of the upper bounds, summed per owner and capped at 100. A person is confirmed when the lower bound reaches the threshold and possible when only the upper bound does.

`queries/threshold_25.cypher` on 00186222 shows why chains matter: Mrs Francine Mary Meggett Jeffs holds 56.25-100% across 2 chains, Jeffs > LASERARCH PROPERTIES LIMITED > STONEWOOD SECURITIES LIMITED (75-100% x 50-75% = 37.5-75%) and Jeffs > ACEHART LIMITED > STONEWOOD SECURITIES LIMITED (75-100% x 25-50% = 18.75-50%). The target's own register page shows only the two companies (`results/mcp_questions.txt`).

### The three regimes

The sanctions tests do not multiply. Under OFAC FAQ 401 a company owned 50% or more by blocked parties is itself blocked, and its own stakes count in full toward its subsidiaries' test.

| Regime | Test | Aggregates holdings | Control counts | Statement |
|---|---|---|---|---|
| OFAC | 50% or more | yes | no | `queries/ofac_50.cypher` |
| UK (OFSI 4.1) | more than 50% held by one person | no | yes | `queries/uk_owned_or_controlled.cypher` |
| EU (Best Practices 11623/24, paras 63 to 64) | 50% or more | yes | yes | `queries/eu_owned_or_controlled.cypher` |
| UN | the EU test applied to UN-listed parties; the Security Council sets no percentage | yes | yes | `queries/un_owned_or_controlled.cypher` |

How indirect holdings count. OFAC (FAQ 401): a company owned 50% or more in aggregate by blocked parties is itself blocked, so its stakes count in full, added to any other blocked owner's stakes; a company short of 50% passes on nothing. The test sums over all chains from every listed party, including chains through listed intermediaries, capped at 100. EU: the same, and a company the listed parties control also passes on its stakes. UK (OFSI 4.1, 4.1.4): each designated person on its own, counting in full the stakes of companies it holds more than 50% of or can appoint the board of, and never adding two designated persons together. Its control limb covers the right to appoint or remove directors, significant influence or control, and voting rights over 50%.

`scripts/write_regime_queries.py` writes all four statements. `tests/ofac_faq401_fixture` holds 18 hand-made ownership trees taken from OFAC FAQs 398, 399 and 401, OFSI 4.1 and EU Best Practices para 63; `scripts/rule_fixture_check.py` runs the Cypher and a plain-Python version (`scripts/ownership_rules.py`) against them, and both agree with all 123 expected verdicts (`results/ofac_faq401_check.txt`). `scripts/rule_store_check.py` compares the two on the whole store (`results/rule_store_check.txt`).

The UN list is not in the committed store, because its terms forbid redistribution; the memo says so. `REGIMES=eu,un scripts/expand_store.sh` adds it locally: 1,008 entries, 10 edges, 1 listed party, and 2 companies owned or controlled, both through a common-name person lead (`results/regime_join_counts_with_un.txt`, `results/four_regime_counts_with_un.txt`).

<details>
<summary>EU list join, the foreign-address guard and the Petropavlovsk case</summary>

- **EU list.** `scripts/build_eu_un_sanctions.py` parses the EU file into 1,798 entities, 4,505 persons and 30,929 name rows (`results/eu_un_sanctions_counts.txt`). `scripts/add_regimes.py` joins them the way the UK join works: a UK registration number when the entry quotes one, otherwise an exact normalised name. It drops person leads whose birth year is more than 2 years from every listed year. That leaves 59 `EU_LISTED_AS` edges, 8 of them strong enough to count as listed parties (`results/regime_join_counts.txt`). Only 2 EU entries quote a UK company number, and 1 EU person edge also agrees on birth month and year.
- **Foreign-address guard.** A company name match does not count when every address on the EU entry is outside the UK. Without the guard, ADMIRAL GROUP PLC, the UK insurer, would match "Admiral Group", an EU listing under the Ukraine programme, and every subsidiary would read as owned. 32 of 47 name-matched company edges carry `country_conflict`.
- **Petropavlovsk subsidiaries are EU only.** The EU lists Petropavlovsk PLC (04343841) by its UK registration number since 20 May 2025. OFAC and the UK list do not name it, so its UK subsidiaries, for example Aricom Treasury Uk Limited (06296371) at 75% to 100%, are owned or controlled under the EU test and have no verdict under the other three. No verdict is not a clearance: the memo marks INCOMPLETE wherever a chain stops at an owner with no ownership record.
- **Rebuild.** `scripts/expand_store.sh BASE OUT` runs the EU, UN and GLEIF steps on a copy of the base store and compacts it with `relate clone`. Two runs give the same counts in every results file.

</details>

### Witness

Each stake on the memo carries `k of N`: the ownership relationships the stake rests on, out of all 1,205,506 ownership and control edges (`OWNS` and `CONTROLS`, `results/schema_counts.json`). Counting N takes 1010.4 ms once per store (`results/memo_timing.txt`). `queries/witness.cypher` re-runs it.

### INCOMPLETE

A chain can stop within 6 hops, or at the 6-hop limit, at an owner with no ownership record: a foreign or unresolved company outside the UK register data, or a UK company with no PSC record. A verdict of not blocked says nothing about what sits behind that owner, so the memo opens with INCOMPLETE and names each such owner, with its chain count and the nearest hop. A company with no owner and no register statement explaining why is INCOMPLETE too. The statement is `queries/incomplete_branches.cypher`, and the site applies the same rule (`web/src/engine/incomplete.ts`). INCOMPLETE marks where the screen stopped. It does not mean anything is hidden.

### One designation away

The memo lists up to 5 parties whose designation alone would put the company at a confirmed 50% or more under the OFAC rule, through chains of up to 6 hops. It uses the same walk as `scripts/designation_impact.py`, and a company party in the top 200 shows its rank with a link to `/what-if`. The memo hides the section when the company is already blocked or listed. Most entries are ordinary parent companies, so read it as how exposed this company is to one more designation, not as a finding about any party. It is a lower bound, not a risk score. Statement `queries/one_designation_away.cypher`.

### Person matching

Each listed individual's names and aliases are `ListedName` nodes with a 128-dimension hashed trigram vector and the list's dates of birth. `scripts/person_matching.py` runs Relate vector `SEARCH` from each listed name into a Person vector index filtered to the list's birth month. It keeps a candidate only when at least 2 name words agree and the PSC surname appears in the list name (cosine 0.8 or more). A list date fixes the month when it is a full date, a month and year, or a range of 12 months or less. A person edge is `dob_match` when the register's birth month and year fall inside such a date, and the script drops it when every list date excludes it.

In the store, the 181 listed Person nodes split by match strength into 97 `dob_match`, 59 `name_only`, 15 `common_name` and 10 `nationality_conflict`; only the 97 can count as listed parties (`results/ofac50_counts.txt`). A hand-check set of 19 `dob_match` edges, seed 887 (`evals/person_match_set.csv`, `scripts/person_matching_report.py`, `results/person_matching.txt`): the birth month and year agree with the list text for all 19, the name for 17, and 17 stand as matches to review (`results/hand_check_stats.txt`).

A `dob_match` is a match to review, shown as "name + DOB month/year match, to review". A name-only match stays a lead. Neither is an identity.

**A name alone never gives a verdict.** `scripts/common_name_guard.py` marks every person match without birth month and year agreement (`name_only`, or a `dob_match` on a name so common in the register that a shared month is likely, `common_name`) with `name_lead = true`, and every sanctions statement leaves a name lead out of the listed parties. A company held only through one gets no OFAC, UK or EU verdict; the memo shows the lead to review. Before this rule the rebuilt store gave 131 UK companies blocked; 28 of them rested only on a person matched by name (a register person who shares a full name with an SDGT-listed person, and no list birth date to compare), and those pages read Blocked. With it the count is 103 (`results/name_lead_effect.txt`). The same guard runs on the Latvian, Estonian and Slovak stores, where the registers give no birth date for most persons (`results/common_name_guard.txt`, `results/lv_name_lead_guard.txt`, `results/ee_name_lead_guard.txt`, `results/sk_name_lead_guard.txt`).

**A shared name and birth month is still not enough when the countries disagree.** `scripts/nationality_check.py` compares the nationality and country of residence on each PSC filing with the nationalities and addresses on the list entry. When they share no country, the match becomes a lead (`nationality_conflict`) and no statement counts it. That took the count from 103 to 94 (`results/nationality_check.txt`, `results/name_lead_effect.txt`). The file names no person it sets aside.

**A middle name no longer hides a listed owner.** Companies House files "Delyan Peevski"; OFAC and the UK list name "PEEVSKI, Delyan Slavchev". The exact-name join missed him. `scripts/middle_name_match.py` matches a register name to a longer listed name when its words are the listed name's first and last words and the list gives a precise date of birth that agrees with the register's birth month and year. The nationality and common-name guards then run over the new edge as over any other: of 56 new edges, 34 stay matches and 22 become leads. The count went from 94 to 108. Among the new ones: Nord Gold SE, held by three Mordashovs; Basic Element UK, held by Oleg Deripaska; G NED, held by Delyan Peevski; Cargologicair and Cargo Logic Holding, held by Alexey Isaykin (`results/middle_name_match.txt`, `results/name_lead_effect.txt`). We found this gap by comparing LinkMap with OpenSanctions ([Against OpenSanctions](#against-opensanctions)).

**An owner filed with no registration number is no longer dropped.** `scripts/build_graph.py` keeps a corporate or legal-person owner only when its filing gives a registration number, so a state body filed without one, and the companies it alone owns, never entered the store. `scripts/unnumbered_owner_match.py` adds such an owner when its normalised name, of 2 or more words, equals the primary name of exactly one entity on the OFAC, UK or EU list, never an alias. It is a name match with no number behind it, so read it as a medium-confidence match to review. It found 4 live ownership records from 2 owners. The Libyan Investment Authority, on the UK list, holds 75-100% of LIBYA OIL SUDAN LIMITED, OLA ENERGY ETHIOPIA LIMITED and LIBYA OIL ERITREA LIMITED, which are now owned or controlled under the UK test. The Islamic Republic of Iran Shipping Lines, on the OFAC list, holds 75-100% of IRINVESTSHIP LIMITED (04110179), dissolved in 2024, which is now blocked under the OFAC rule (`results/unnumbered_owner_match.txt`, `results/four_regime_verdicts.tsv`). That took the OFAC count from 108 to 109 (`results/name_lead_effect.txt`). A name that matches only an alias stays out: a 'MINISTRY OF DEFENCE' alias would have matched two UK companies owned by the UK's own ministry.

### Owners on the designation date

The register keeps ended stakes. `scripts/transfers.py` adds 780 of them as `OWNED` edges, for companies that are listed, owned by a listed party, or that had a listed owner (`results/ceased_edges_counts.txt`). All 5,764 UK designations carry their `designated_on` date. The memo prints "Owners on the designation date", and `queries/post_designation_transfers.cypher` finds designated owners whose stake ended after designation. `results/post_designation_transfers.txt` counts 10 cases at any lag, 1 within 30 days, and 2 within 90 and within 180 days. The memo calls each a divestment to review, because many divestments are legitimate and some are required. Most of the 10 rest on weak name matches to common names, so they are leads, not identities (`results/post_designation_transfers.txt`).

Example: CEVA GROUND LOGISTICS UK LIMITED (01544410). JSC Russian Railways held 75-100% from 6 April 2016, the UK designated it on 24 March 2022, and its stake ended on 7 April 2022, 14 days later. CMA CGM S.A. was notified as the 75-100% owner on 6 April 2022. The live Companies House PSC pages confirm the dates for 9 of 9 cases in the frozen set (`evals/transfers_live_set.csv`, checked 2026-12-02). That check covers dates and PSC status only.

<details>
<summary>The memo for 01544410, as text</summary>

`python3 scripts/memo.py 01544410` prints this (first lines; each line comes from a Cypher statement printed under "Cypher used"):

```
Ownership memo for company 01544410 (owner chains up to 4 hops; sanctions tests up to 6)

INCOMPLETE: the screen stops at 1 point where ownership is missing or unknown. A verdict of not blocked does not cover what sits behind
    Cma Cgm S.A. (562 024 422 RCS MARSEILLE): outside the UK register data (foreign or unresolved); 1 chain, nearest at 1 hop

Cma Cgm S.A. [Company] 75-100% verdict: confirmed  witness: 1 of 1205506
    Cma Cgm S.A. -> CEVA GROUND LOGISTICS UK LIMITED
      75-100% = 75-100%

Owners on the designation date (UK 'Date Designated'; stakes that ceased later are shown with their end date):
    Jsc Russian Railways designated 2022-03-24 (unique name match)
      Jsc Russian Railways 75-100% (notified 2016-04-06, ceased 2022-04-07)

Control paths (not multiplied, not part of the share):
    none

Declared parents (GLEIF accounting consolidation, CC0; a control path, not a share, not used by any sanctions test):
    none, or this company has no LEI

Ownership loops to review (companies that own each other round a loop through this company; many are legitimate group structures or register errors):
    none

Register flags (current PSC statements, super-secure records and exemptions):
    none

Sanctions screening (one graph, four regimes: OFAC, UK, EU, UN; match strength per blocker: registration number, name + DOB month/year match to review, or name lead):
OFAC: no stake held by a listed party through OWNS chains of up to 6 hops
UK: no UK-designated person holds more than 50% or controls this company
EU: no EU-listed party holds 50% or more in aggregate or controls this company
UN: the UN list is not loaded in this store. The UN terms of use do not allow redistribution, so the committed store leaves it out; add it locally with REGIMES=eu,un scripts/expand_store.sh

One designation away (collapsed, 1 party): the largest lower bound is 75% via Cma Cgm S.A.; shown in full only when the OFAC verdict is possibly blocked, where one designation can settle it.
```

The current owner is not listed. The memo shows who owned the company on the day of designation, and that the stake ended 14 days later. The owner now is a French company with no UK register entry, so the memo says INCOMPLETE: LinkMap screened nothing above CMA CGM S.A.

</details>

### Declared parents from GLEIF

`scripts/add_gleif.py` loads the UK LEIs that have a GLEIF parent, and those parents: 11,282 `LegalEntity` nodes, 9,180 `HAS_LEI` and 14,671 `CONSOLIDATES` edges. Each edge records whether the PSC chain shows the parent. 3,101 UK companies have a declared parent that their PSC chain does not show within 8 hops, and 1,436 of the 1,787 absent parents sit outside Companies House (`results/gleif_layer_counts.txt`). Two GLEIF parents match an OFAC, UK or EU primary entity name, and both already sit in the PSC chain: BANK SADERAT IRAN, and ADMIRAL GROUP PLC against an unrelated EU listing. A GLEIF parent means accounting consolidation with no percentage, so it is a control path, never adds to a share, never enters a sanctions test, and does not extend a chain into a foreign register. `queries/declared_parents.cypher` feeds the memo section.

### Ownership loops

This is the "company ownership rings" idea as a memo section. `queries/ownership_rings.cypher` finds companies that own each other through `OWNS`: A owns B and B owns A, or A owns B, B owns C and C owns A. It lists each loop once, from its lowest company number, with the circular stake (the product of the stakes round the loop, lower and upper bounds).

`results/ownership_rings.txt` counts 389 loops on 759 companies. 362 are pairs, 272 of them at a lower bound of 50% or more both ways. 27 are three-company loops, 14 at 50% or more on every link. No loop has a member with a strong sanctions listing, and 1 has a weak alias-name lead. 8 touch a company with a register flag. 249 have a trustee, nominee, custodian or employee-ownership-trust company among the members, by name.

Many loops are legitimate. The first is JOHN LEWIS PARTNERSHIP PLC (00238937) and JOHN LEWIS PARTNERSHIP TRUST LIMITED (00481406), each shown with 75-100% of the other, a circular stake of 56.25-100%: a trust that holds a company's shares for its employees while the company funds the trust looks like this. Others will be filing errors, and the data cannot tell them apart.

The live check (`results/rings_handcheck_live.txt`, 5 of 5 loops, every link an Active PSC with the same band, 10 fetches, 2026-12-02) shows only that the register still says what the store says. Loops longer than three companies come from networkx, under [graph algorithms](#graph-algorithms-and-the-notebook).

### The designation what-if

For any party in the store, LinkMap answers which companies the OFAC 50% rule would newly block if that one party were designated. `scripts/what_if.py` works on a copy of the store inside one transaction. It sets `autocommit = False`, creates a `LISTED_AS` edge from the party to a new `Sanctioned` node, reruns `queries/ofac_50_all.cypher` and calls `rollback()`. Then it checks the store is unchanged: no what-if node is left and the screening rows equal those from before. The screening inside the transaction includes stakes held through other listed parties.

```
pip install relate-db
python scripts/designation_impact.py
python scripts/what_if.py 07343707
python scripts/what_if.py 1017856 --person
python scripts/what_if_check.py
python scripts/what_if_handcheck.py
```

`scripts/designation_impact.py` ranks every party by how many companies its designation alone would put at a confirmed 50% or more (lower bound). Top 5 (`results/designation_impact.txt`, full ranking in `results/designation_impact.tsv`):

| Rank | Party | Companies at confirmed 50% or more |
|---|---|---|
| 1 | CSC FINANCIAL SERVICES HOLDINGS LIMITED (10763268) | 1708 |
| 2 | Mr Andrew Simon Davis | 1265 |
| 3 | HARKERS ASSOCIATES LIMITED (07343707) | 1233 |
| 4 | Mr Douglas John David Perkins | 1100 |
| 5 | Mrs Mary Lesley Perkins | 1100 |

The register files more than a thousand foreign owners under the registration number "N/A". `scripts/build_graph.py` keys such owners on number, name and country of registration, so they stay separate nodes and none reaches the top of the ranking (`results/placeholder_owners.txt`).

The transaction agrees with the ranking for 8 of 8 top parties, each with a clean rollback (`results/what_if_check.txt`). A live hand-check took 3 reached companies for each of 3 top parties (seed 887, 10 requests to Companies House) and found 9 of 9 still showing every link as an active PSC at the store's band (`results/what_if_handcheck.txt`). Only 1 of the 9 goes through an intermediate company, and the check did not fetch the `/filing` pages. Large holding groups and corporate-services nominees top the list, so the ranking measures how much a party holds, not how likely a designation is. The ranking designates the party alone and ignores other listed parties; the transaction includes them.

`/what-if` on the site shows the top 200 rows as a searchable table; `node web/scripts/build_what_if_data.mjs` writes `web/src/data/what_if.json` from the TSV and the two check files.

### What the memo shows

Each item is a section of the memo on the site and in `scripts/memo.py`.

- Owners at 25% or more through chains of up to 4 hops, each with its band, its chains and a witness count.
- OFAC, UK and EU verdicts side by side, with the chain and the match strength of each listed party. The UN cell reads "Not loaded" unless you added the list locally.
- Declared parents from GLEIF, direct and ultimate, marked when the PSC register does not show them.
- Owners on the designation date, and stakes that ended after a UK designation, as divestments to review.
- Control paths, register flags and ownership loops to review.
- INCOMPLETE when a chain stops at an owner with no ownership record, naming that owner.
- One designation away, up to 5 parties.
- A verdict badge to embed, a Cypher console with the memo's statements, and a Markdown download.

![The LinkMap landing page with a real memo and real example companies](assets/readme/linkmap-site-home.png)

[![The live screening memo for CEVA GROUND LOGISTICS UK LIMITED (01544410)](assets/readme/linkmap-memo-01544410.png)](https://trylinkmap.vercel.app/screen/01544410)

*CEVA Ground Logistics UK (01544410), with the owner at designation and the date its stake ended. Live pages at 1280 px, taken by `web/scripts/readme_shots.mjs`.*

### In the browser

https://trylinkmap.vercel.app opens any of the 1,014,829 companies with no server code. Each route is prerendered with its own title, description, canonical link and structured data, plus `/sitemap.xml`, `/robots.txt` and `/llms.txt`. `scripts/build_shards.py` cuts the store into 204 shards of 5,000 companies each (median 406,561 bytes) and 103 name files (10,436,711 bytes), 307 files and 90,855,428 bytes in all (`results/shard_stats.txt`). To open a company the page fetches one shard, cuts out the company's upstream ownership (up to 7 hops), loads it into a fresh `@relate/relate-wasm` store in the tab and runs the memo Cypher there. On the live site, opening a company takes a median 89 ms from click to data once the engine is loaded, most of it the shard fetch (median 72 ms), the memo statements take a median 17.9 ms in WASM, and the first memo after a cold load took 1,408 ms, with 513 ms to load the engine (`results/web_api_timing.txt`, headless Chromium). Served from a local build, the same opens take a median 23 ms (`results/web_api_timing_local.txt`).

The first design ran `relate` and `linkmap.rl` in a Vercel Python function. Vercel killed it for running out of memory on 3 of 3 requests (14.8 to 16.7 s each), because the store loads fully into RAM, 2.6 GB at peak, and the Hobby plan gives 2 GB. Static shards need no memory beyond the browser's.

- **Portfolio.** `/portfolio` screens a counterparty list: paste company names or Companies House numbers, one per line or as CSV text with a name or number column, or press "Try 10 sample names". LinkMap matches each name to a UK company in the tab with the search panel's own name index, shows the company it picked with its level (same name, similar name with a percentage, no close match) and up to four other candidates to pick from, and lists every name it could not match. A name match is a match to review, never an identity. On 10 sample names, including a misspelt one and one not in the store, every match and every answer equals the answer for the typed number (`results/portfolio_names_check.txt`). Each company gets the OFAC and UK rulings, register flags and ownership loops, a link to its memo, and a Markdown or CSV report. The page keeps the previous run in the browser and shows what changed; the list never leaves the browser.
  `node web/scripts/portfolio_check.mjs` (seed 887) screened 100 companies in the page, and all 100 got the same verdict as the CLI memo, with no page error, in 2.5 s, a median 25.3 ms per company, with 72 shard fetches (`results/portfolio_check.txt`).
- **Console.** Every memo ends with a console (button "Open the console", anchor `#run-cypher`) holding the exact statements behind the memo, editable, with `$number` and `$total` as parameters. It is read-only, stops at 5 s and shows the first 200 rows. Ctrl or Cmd + Enter runs the statement against the graph loaded in the tab.
- **Tour.** `/screen/05012671?tour=1`, or "Take the tour" on the landing page, walks through the memo in six steps: the verdict, the ownership chain, the two laws, register flags, ownership loops and the console.
- **Badge.** Each memo builds an SVG badge in the tab with the company number, the OFAC ruling, the UK ruling, and INCOMPLETE when it applies, with Copy HTML, Copy Markdown and Download SVG buttons. The snippets carry the badge as a data URL, so it needs no server; GitHub strips inline data images from READMEs, so on GitHub download the SVG and commit it. 5 of 5 example memos pass `web/scripts/badge_check.mjs` (`results/badge_check.txt`).
- **Open in.** `/how-it-works#open-in` has the Bolt and MCP steps from [Neo4j Browser, drivers, GDS and Aura](#neo4j-browser-drivers-gds-and-aura) and [The Investigator and MCP](#the-investigator-and-mcp).
- **Relate's own plan.** The console has Explain and Profile beside Run. Each run shows Relate's plan tree with rows, time and DB hits per operator, the parse, plan and execute times, and Relate's notices with their remedies. "Profile every memo statement" runs PROFILE on all 15 statements the memo ran. `scripts/memo_plans.mjs` runs the page's worker in Node: 45 of 45 statements on three companies return a plan and a profile (`results/memo_plans.txt`).
- **Set a record aside.** On a blocked or possibly blocked memo, each ownership record and list match on a chain from a listed party can be set aside, alone or several at once. The tab rebuilds the graph without them in a scratch Relate database, reruns `queries/ofac_50.cypher` and shows the verdict before and after; the loaded graph never changes. For each of the 109 blocked companies, the records that unblock it alone are exactly those its support set lists (109 of 109, `scripts/setaside_check.mjs`, `results/setaside_check.txt`): 263 records offered across the 109 memos (the 192 distinct relationships above, many shared by several companies), 211 of them unblock a company alone, and the loaded copy is unchanged after every set-aside.
- **Ended stakes.** A shard follows owners through ended stakes too, as the CLI's `OWNS|OWNED` walk does, so a memo shows a listed person behind a former owner (Chelsea Football Club Limited: FORDSTAM LIMITED, whose owner matches the UK entry for Roman Abramovich, held 75-100% until 81 days after that designation).
  For every one of the 569 companies whose chain crosses an ended stake, the page and the CLI give the same owners on the designation date: 569 of 569 (`scripts/ceased_chain_parity.mjs`, `results/ceased_chain_parity.txt`).

## Results

A script in `scripts/` writes each number to `results/`, and each results file starts with the command that wrote it.

| Result | Number | Output |
|---|---|---|
| Agent answers on 60 frozen questions, with the graph tools and without (DeepSeek V3.2 on Amazon Bedrock, see [The A/B](#the-ab-one-model-with-and-without-linkmaps-graph-tools)) | 59 against 45 | `results/agent_ab_summary_deepseek-v3.2.txt` |
| The same with GLM-5 on Amazon Bedrock | 58 against 49 | `results/agent_ab_summary_glm-5.txt` |
| UK companies blocked under the OFAC 50% rule | 109, of which a list lookup finds 34 (through listed companies only: 10, of which 5) | `results/ofac50_counts.txt` |
| UK companies OFAC blocked and not owned or controlled under the UK test | 85 of 175 (6 of 85 counting listed companies only) | `results/sanctions_verdict_counts.txt` |
| UK companies owned or controlled under the EU test with no OFAC or UK verdict | 11 | `results/four_regime_counts.txt` |
| LEI entities with a listed parent in their GLEIF chain | 101, 100 of them outside the UK | `results/global_listed_parent_counts.txt` |
| Frozen PSC declarations recovered as confirmed through chains, with the declared edge held out | 158 of 500 (31.6%) | `results/eval_results.txt` |
| Computed band overlaps the declared band | 462 of 500 (92.4%) | `results/eval_results.txt` |
| Companies with only corporate owners on the register where LinkMap names a person at 25% or more, confirmed | 124,085 of 460,103 (26.97%) | `results/usefulness.txt` |
| Full CLI memo, 15 statements (6 ownership, 9 screening; loops not timed), median | 31.2 ms | `results/memo_timing.txt` |
| Store size | 102,264,832 bytes | `results/store_info.json` |
| Companies blocked, or owned or controlled, through ownership and named by no list, frozen and timestamped on 8 Dec; named by a list since | 110; 0 | `results/forecast_score.txt` |
| UK companies with a GLEIF declared parent that their PSC chain does not show | 3,101 | `results/gleif_layer_counts.txt` |
| Rule code against 18 hand-made trees from OFAC, OFSI and EU guidance, Python and Cypher | 123 of 123 expected verdicts | `results/ofac_faq401_check.txt` |
| Rule code against 30 cases written blind from the OFAC, OFSI and EU guidance, Python, Cypher and store-wide | 174 expected verdicts, 0 disagreements | `results/blind_check.txt` |
| `scripts/ofac50.py` against the five worked examples on OFAC FAQ 401, stakes and verdicts | 5 of 5 | `results/ofac_faq401_text_check.txt` |
| Chains still standing on the live Companies House pages (the country guard now marks the list match behind 18 of them as a lead) | 20 of 20 | `results/handcheck_live.txt` |
| Independent plain-Python walk agrees with the store | 475 of 475 companies | `results/independent_walk.txt` |
| Page memos identical to the CLI memo on the live site, OFAC, UK, EU and GLEIF parents included | 200 of 200 random, 186 of 186 with a verdict, 759 of 759 in an ownership loop | `results/web_api_parity.txt` (local build, 4 Dec store: `results/web_api_parity_local.txt`) |
| Browser LEI memo against the CLI | 135 of 135 | `results/global_parity.txt` |
| Latvian, Estonian and Slovak page memos against the CLI, random and with a verdict | 50 and 26, 50 and 54, 50 and 52, all equal | `results/lv_web_parity.txt`, `results/ee_web_parity.txt`, `results/sk_web_parity.txt` |
| Links that cross a border between the UK, Latvia, Estonia and Slovakia | 1,339; 1,529 companies held through one; 52 chains cross two borders | `results/crossborder_chains.txt` |
| UK public contract awards to a company with an OFAC, UK or EU verdict | 0 of 702,373 | `results/contracts_counts.txt` |
| Awards to companies whose controlling chain ends outside the UK | 18,990 awards to 2,280 companies | `results/contracts_counts.txt` |
| INCOMPLETE label and One designation away, CLI and page identical | 337 of 337 | `results/incomplete_parity.txt` |
| Owners on the designation date, page against CLI, every company whose chain crosses an ended stake | 569 of 569 | `results/ceased_chain_parity.txt` |
| UK test replayed on each designation date: companies owned or controlled from that day; never named by the UK list; stake since ended | 84 over 40 dates; 83; 13 | `results/asof_replay.txt` |
| "Set this record aside" in the page, against the support set | 109 of 109 blocked companies | `results/setaside_check.txt` |
| Relate's own EXPLAIN and PROFILE for each memo statement, run in the page | 45 of 45 | `results/memo_plans.txt` |
| The same OFAC 50% walk as recursive SQL in SQLite and DuckDB | 109 blocked in every SQL form, the same companies as Relate | `results/sql_baseline.txt` |
| Mutated ownership records, Relate against the independent walk | 19,618 of 19,642; the other 24 sit deeper than the statement's 6 hops | `results/mutation_check.txt` |
| Companies labelled INCOMPLETE | 434,370 (42.80%) | `results/incomplete_counts.txt` |
| Companies with a One designation away section | 733,781 (72.31%) | `results/one_away_counts.txt` |
| Ownership loops to review | 389 on 759 companies | `results/ownership_rings.txt` |
| Designation what-if against the ranking, clean rollback | 8 of 8 top parties | `results/what_if_check.txt` |
| Portfolio screening, page against CLI | 100 of 100 | `results/portfolio_check.txt` |
| Cypher gate, statements and recipes | 53 of 53 | `results/cypher_gate.txt` |
| Agent pack recipes | 10 of 10 | `results/agent_pack_check.txt` |
| Saved Neo4j Browser queries that run read-only | 17 of 17 runnable | `results/saved_queries_check.txt` |
| Statements on the Relate CLI, Relate WASM and Neo4j, differences triaged | 657, finding 13 undocumented Relate 1.5.0 issues | `results/diff_summary.txt`, `results/diff_repros.txt` |
| Relate issues filed upstream, and fixes the maintainers merged for them | 5 filed; fixes merged for all 5 (#1286, #1288, #1426, #1488, relate-web#104), 3 of them shipped in Relate v1.6.0; the docs fix merged with us as co-author | `results/relate_upstream.txt` |
| Hybrid name search (WRRF), top-1 on 200 queries, against full-text alone | 96.0% against 88.0% | `results/hybrid_search_eval.txt` |
| Browser name search, recall@1 on 200 queries, hybrid against prefix only | 99.5% against 21.0% | `results/name_search_eval.txt` |
| Cold load to first memo on the live site, headless Chromium | 1,408 ms (engine load 513 ms) | `results/web_api_timing.txt` |
| Memo statements in the browser's WASM engine, median | 17.9 ms | `results/web_api_timing.txt` |
| Console checks | every check passes, 0 failed | `results/console_check.txt` |
| Linked repo paths and routes that exist | 106 of 106 | `results/web_link_check.txt` |
| Extension store against the reference build | verdict MATCH | `results/extension_counts.txt` |
| Browser interaction check on the live site, at 390 and 1280 px | 925 of 925 passed | `results/web_interaction_check_live.txt` |
| Lighthouse on `/` (performance, accessibility, best practices, SEO) | 100, 100, 100, 100 | `results/lighthouse.txt` |

A list lookup finds 34 of the 109 because those 34 are listed themselves. The other 75 are blocked and on no list. The 158 of 500 comes from the same register as the declarations, so it is a hold-out test, not accuracy against an outside source (see [Limits](#limits)).

<details>
<summary>Every result with its script, scope and caveats</summary>

- **OFAC 50% rule.** Script `scripts/ofac50.py --all`, output `results/ofac50_counts.txt` ("company-and-dob-matched-person-blockers confirmed (lo>=50): 109", "confirmed and directly listed: 34", "confirmed, blocked but on no list: 75"). The 109 reach a lower-bound aggregate of 50% or more. Another 18 are possibly blocked on the upper bound only. The listed parties are companies matched to a list entry by registration number or by a strong name match, and people whose name and birth month and year agree with the list. Counting listed companies only, 10 are blocked, 5 of them listed, and the 5 on no list are all dissolved. Of the 109, 28 are still on the register and 81 are dissolved (`scripts/register_status.py`).
- **Country guard.** A name match alone can name the wrong company. `scripts/ofac_country_guard.py` keeps such a match as a lead, not a blocker, when the SDN entry's addresses and registration numbers name only countries other than the UK (37 matches), when a foreign owner's full name differs from the list name (20 of 27), or when the SDN entry quotes a UK company number and the matched company has another one (3, among them LEISURE FOCUS LIMITED 13393994, where the listed company is OE006449). Output `results/ofac_country_guard.txt`; the regime queries read the edge's `country_conflict` property.
- **Hold-out.** Of 500 frozen PSC declarations with the declared edge held out, LinkMap recovers 158 (31.6%) as confirmed through chains alone and the other 342 as possible within the register's bands, and missed none. Script `scripts/eval_run.py` (set built by `scripts/eval_build_set.py`), output `results/eval_results.txt` and `results/eval_results.json`, checksum in `evals/frozen_set.sha256`. No query used the held-out edge.
- **Usefulness.** For 460,103 companies whose register page shows only corporate owners, LinkMap names a natural person at 25% or more, confirmed, for 124,085 (26.97%), and with possible matches for 239,202 (51.99%). The register page names no person for any of them, which is how we chose the population. Script `scripts/usefulness.py`, output `results/usefulness.txt` and `results/usefulness.json`. A check of the batched statement against `queries/effective_ownership.cypher` on 300 companies found 0 mismatches.
- **Memo timing.** 15 statements in 31.2 ms median (min 28.2, max 42.7) over 50 random companies, seed 887: 6 ownership statements (including the witness and INCOMPLETE branches) and 9 screening statements (register flags, OFAC, UK, EU, UN, designation-date owners, one designation away, declared parents and the loaded-lists check). The ownership loop statement is not timed. Script `scripts/time_memos.py`, output `results/memo_timing.txt`.
- **Store.** 102,264,832 bytes (`results/store_info.json`), under GitHub's 100 MiB file limit, with the public contract awards now inside it. `scripts/build_graph.py` writes node and relationship counts to `results/graph_counts.txt`.
- **Live check.** On 2026-12-03, 20 of 20 seeded chains still stood on the live Companies House pages (`scripts/handcheck_live_select.py`, `scripts/handcheck_live_check.py`, set checksum in `evals/handcheck_live_set.sha256`). That check confirms the register chain, not the list match at its top. The country guard, added after it, rejects the list match behind 18 of the 20: the owner shares a name with an SDN entry registered in another country or under another company number. The 2 that stay blocked are on the register as checked.
- **Two laws.** 175 companies have a verdict under OFAC or the UK test: 85 OFAC blocked and not owned or controlled under the UK test, 24 both, 51 UK only (48 not blocked by OFAC and 3 possibly blocked), and 15 possibly blocked by OFAC with no UK verdict. 12 are OFAC blocked only because two or more blockers' stakes add up, which the UK test never does. Counting listed companies only, 19 have a verdict: 6 OFAC blocked and not UK owned or controlled, 4 both, 7 UK only and 2 possibly blocked. Script `scripts/sanctions_verdicts.py`, output `results/sanctions_verdict_counts.txt` and `results/sanctions_verdicts.tsv`.
- **Four regimes.** 186 companies have a verdict under at least one of OFAC, UK and EU: 109 OFAC blocked, 75 UK owned or controlled, 22 EU owned or controlled. 3 have a verdict under all three: BASIC ELEMENT UK LIMITED, NEPTUNUS OVERSEAS LIMITED and SBERCOIN LTD. 11 are EU only, among them the UK subsidiaries of Petropavlovsk PLC. Script `scripts/four_regimes.py`, output `results/four_regime_counts.txt` and `results/four_regime_verdicts.tsv`.
- **INCOMPLETE.** 434,370 of 1,014,829 companies (42.80%). 298,151 (29.38%) have a branch within 6 hops that ends at an owner with no ownership record, or at the 6-hop limit; 93,087 of those branches end at a company outside the UK register data. The root rule adds 136,312 more: 535 with an owner unknown or unconfirmed statement, 79,947 with only a control record and no ownership stake, and 55,830 with no owner and no register statement. Script `scripts/incomplete_counts.py`, output `results/incomplete_counts.txt`. CLI and page agree on the label and on One designation away for 337 of 337 sampled companies (`scripts/incomplete_parity.py`, `results/incomplete_parity.txt`).
- **One designation away.** 733,812 of 1,014,829 companies (72.31%) have at least one party whose designation alone would put them at a confirmed 50% or more, and 364,393 have at least 2. Any parent with 50% or more counts, which is why the share is high. The memo hides the section for 31 companies already blocked or listed, so 733,781 memos show it, and lists at most 5 parties where 26,174 companies have more. Script `scripts/one_away_counts.py`, output `results/one_away_counts.txt`.
- **Loops.** Script `scripts/ownership_rings.py`, output `results/ownership_rings.txt` and `results/ownership_rings.tsv`. Live check `scripts/rings_handcheck_live.py`, set `evals/rings_live_set.csv`, output `results/rings_handcheck_live.txt`.
- **Independent walk.** `scripts/independent_walk.py` recomputes the OFAC 50% aggregate in plain Python from the raw PSC snapshot (33 zips, current share-band records only), with no graph and no Cypher. It takes only the 75 company and 97 person strong listings from the store, once. It keeps a corporate owner filed with no registration number only when its name key is a strongly listed party, as the store does, and follows OFAC FAQ 401 as a fixpoint over the raw edges with no hop limit, capped at 100. It matches the store on 475 of 475 companies (300 seeded random plus the 175 with a sanctions verdict), and over the whole store it finds the same 127 companies at hi 50 or more and the same 109 at lo 50 or more. None of the 300 random companies has a blocked direct owner, so the 175 verdict companies carry the test. The last run took 161 seconds; output `results/independent_walk.txt`.
- **SDN numbers.** Of 91 UK company numbers in SDN entries, 46 exist in Companies House and LinkMap joins them by exact number; it counts the other 45 without joining them. 5 of 16 UK list numbers do not exist either (`results/sanctions_join_counts.txt`).
- **Web parity.** On the live site, page memos match `scripts/memo.py` for 200 of 200 random companies, 186 of 186 with a verdict and 759 of 759 in an ownership loop, comparing screening values, not sentences: owners with bands, verdicts, chains, witness counts, the OFAC, UK and EU rows, GLEIF declared parents, flags and control paths. Script `scripts/web_api_parity.py`, on the live site (`results/web_api_parity.txt`) and locally (`results/web_api_parity_local.txt`).
- **Name search.** Browser search reaches recall@1 of 99.5% against 21.0% for prefix only on 200 queries, and 99.0% against 21.5% on a held-out seed (`scripts/name_search_eval.mjs`, `results/name_search_eval.txt`). CLI search for "selvic shipping" takes a median 3,235 ms of query time and 14,724 ms wall (`scripts/time_search.py`, `results/search_timing.txt`).
- **Site.** Lighthouse mobile emulation gives `/` and `/screen/06296371` 100 on all four categories (`results/lighthouse.txt`, a local `npx lighthouse` run; the file records the settings). The interaction check passes 925 of 925 checks on the live site at 390 and 1280 px (`web/scripts/interaction_check.mjs`, `results/web_interaction_check_live.txt`), and unknown addresses return 404 (`web/scripts/status_check.sh`, `results/web_status_codes.txt`). Every console check passes (`web/scripts/console_check.mjs`, `results/console_check.txt`), and 106 of 106 repo paths and routes linked from the site exist (`web/scripts/link_check.mjs`, `results/web_link_check.txt`).
- **Agent pack.** 53 of 53 statements and recipes pass the Cypher gate, and it rejects 3 of 3 negative controls (`scripts/cypher_gate.py`, `results/cypher_gate.txt`). 10 of 10 recipes in `agent/SKILL.md` return the row counts they state (`scripts/agent_pack_check.py`, `results/agent_pack_check.txt`).
- **Agent A/B in detail.** DeepSeek with the graph: 41 of 42 positives, 18 of 18 negatives, 11 of 11 sanctions verdicts two or more hops from a listed party, 60 of 60 answers cited. Without it: 28 of 42 positives, 17 of 18 negatives, 7 of 11 at two or more hops. Transcripts in `results/agent_ab/deepseek.v3.2/`.
- **Evaluation budget.** `scripts/budget_sweep.py` ran all 20 memo statements on the 6,313 hardest companies of `linkmap.rl` as built before the 4 Dec rebuild (most owners, longest chains, all 78 with a verdict on that build) and the one-designation-away statement on every one of 171,791 Latvian companies. Before the rewrite of `queries/one_designation_away.cypher`, two Latvian companies hit Relate's evaluation budget; after it none do, and every row is identical where the old statement finished (`results/budget_sweep.txt`).
- **Rebuild diff.** `scripts/rebuild_diff.py` compares every number before and after the rebuild with person matching and ended stakes (`results/rebuild_diff.txt`). Before the date-of-birth step dropped name-only leads, 187 companies had a verdict and 91 were blocked.

</details>

### The forecast

`scripts/forecast_freeze.py` takes every company in the four registers with a confirmed verdict (listed companies, and listed persons whose name and birth month and year match the register) under a regime whose own list does not name it, plus every LEI entity under a listed GLEIF parent that no list names. It downloads the OFAC SDN and alias files, the UK Sanctions List and the EU consolidated list that day, drops any company those lists already name (3 on 8 Dec: Bank Saderat PLC, Eiger Shipping SA and VTB Capital PLC), and writes `forecast.tsv`, every list entry id (`list_baseline.json`) and `manifest.json` with each file's and each store's sha256.

`scripts/forecast_score.py` checks both files against the manifest, downloads the lists again and finds the entries added since the freeze. A hit is a forecast company that a new entry names: by exact normalised entity name of 2 or more tokens, by a UK company number in the entry, or by an LEI an OFAC entry quotes. The score is reported whatever it is, 0 included.

```
ots verify forecast/2026-12-08/manifest.json.ots
python3 scripts/forecast_score.py
```

`ots` is the OpenTimestamps client (`pip install opentimestamps-client`). A proof becomes verifiable against a Bitcoin block a few hours after the stamp; until then `ots verify` reports it as pending.

### Against OpenSanctions

OpenSanctions is the free tool an analyst would reach for. Its graph tags a company `sanction.control` when a sanctioned entity holds any stake in it, at any depth. LinkMap applies the OFAC, UK and EU percentage tests to the official lists. Neither is ground truth, and a flag from either is a lead. `scripts/incumbent_check.py` and `scripts/opensanctions_control_check.py` compare the two on the OpenSanctions collection of 8 Dec (CC BY-NC 4.0), in both directions.

**LinkMap's 109, looked up in OpenSanctions.** Looked up by company number, then by name, 40 of the 109 are sanctioned entities in OpenSanctions and 8 carry a tag linking them to a sanctioned owner. The other 61 are not in its collection as a company. Of the 75 on no list, it holds 6 as sanctioned and tags 8 as controlled. For 30 of the 61, the company number appears only inside a PSC reference on the owner's record, so a search for the company returns nothing. Every OFAC entry those 61 verdicts rest on is in OpenSanctions (`results/incumbent_check.txt`).

The lookup also turned up 3 of LinkMap's 75 "on no list" companies that OpenSanctions holds as OFAC-listed themselves: IRINVESTSHIP LIMITED, ERJM LIMITED and Nord Gold SE. LinkMap's direct-listing match did not find those entries, and its 50% verdict blocks the companies anyway (`results/incumbent_check.txt`).

**OpenSanctions' 160, looked up in LinkMap.** OpenSanctions tags 160 UK companies `sanction.control`. For each, `scripts/opensanctions_control_check.py` follows OpenSanctions' own ownership route and asks what LinkMap says (`results/opensanctions_control_check.txt`):

- 25: LinkMap reaches a settled verdict too.
- 3: LinkMap finds them possibly blocked only, because the share band straddles 50%.
- 92: outside LinkMap's scope. Every sanctioned owner OpenSanctions reaches is on none of the OFAC, UK, EU or UN lists; they come from other sources, such as the Ukrainian NSDC list, behind 66 of them.
- 8: name only. The only route runs through a UK person OpenSanctions joined to a listed person by name, where the official list gives a different birth month or year, none, or a different spelling.
- 1: below the threshold. Every route is at most 50% for OFAC, or not more than 50% without board rights for the UK and EU tests.
- 2: unknown. OpenSanctions' route gives no stake size, so neither test can be applied.
- 5: leads. LinkMap holds the owner's list match but sets it aside by design (a common name, an alias spelling, or no list birth date to compare), so the memo shows a lead, not a verdict.
- 24: LinkMap gaps, where OpenSanctions' route holds and LinkMap gives no verdict. 12 are overseas entities, because the Register of Overseas Entities is not loaded; 6 are no longer on the register; 3 have a corporate or state owner filed with no registration number that the unnumbered-owner rule does not match, among them SILPHIUM ASSET MANAGEMENT LIMITED; 2 are in the store but no owner carries a list match, because of a spelling or legal-form difference; 1 has no live PSC filing (`results/opensanctions_control_check.txt`).

Each tool reaches companies the other does not. OpenSanctions reaches lists LinkMap does not load, overseas entities and dissolved companies. LinkMap sums the stakes of several listed owners, applies each regime's percentage test, and screens companies OpenSanctions does not hold. The middle-name and unnumbered-owner rules above came out of this comparison.

## Registers and coverage

<details>
<summary>Each register and what it covers</summary>

| Scope | What LinkMap does | Store and page |
|---|---|---|
| UK register | Ownership chains from the Companies House PSC snapshot, as share bands, up to 4 hops for owners and 6 for sanctions tests | `linkmap.rl`, `/screen/<number>` |
| Sanctions lists | OFAC SDN, UK Sanctions List and EU consolidated list in every store; the UN list is an opt-in local step | rulings per regime on every memo |
| Other countries, by LEI | GLEIF consolidation parents checked against the same three lists. GLEIF has no percentages, so the OFAC reading is "control indicated, percentage unknown" | `linkmap-global.rl`, `/entity/<LEI>` |
| Latvia | The Enterprise Register's shareholders, with exact percentages: 167,489 companies, 184,828 shareholding edges (`results/lv_counts.txt`) | `linkmap-lv.rl`, `/lv` |
| Estonia | The e-Business Register's shareholders with exact percentages and declared beneficial owners: 326,185 companies, 394,034 shareholding edges, 54 with a verdict (`results/ee_counts.txt`) | `linkmap-ee.rl`, `/ee` |
| Slovakia | The register of legal entities, with each member's deposit share standing in for its stake: 398,079 companies, 520,590 shareholding edges, 52 with a verdict (`results/sk_counts.txt`) | `linkmap-sk.rl`, `/sk` |
| Across borders | Owners matched by their own registration number in another country's register, plus GLEIF: 1,339 links cross a border, 1,529 companies are held through one, and 52 chains cross two borders (`results/crossborder_chains.txt`) | report, not one merged graph |

The Latvian, Estonian and Slovak stores use the UK store's labels and properties, so every query in `queries/` runs on them unchanged, and the browser runs one shared country page (`web/src/country/CountryPage.tsx`) with a config per country.

### Why the UK came first

We surveyed the registers on 3 Dec 2026. A register qualifies when anyone can download its owners in bulk, with no account, under a licence that allows reuse. Percentages matter because the OFAC 50% rule and the UK and EU tests need a share, not just a name.

The UK PSC register is the largest free bulk register of owners, and it gives every holding as a band. Most EU registers closed public access after the Court of Justice ruled on 22 November 2022 (Joined Cases C-37/20 and C-601/20, [press release No 188/22](https://curia.europa.eu/jcms/upload/docs/application/pdf/2022-11/cp220188en.pdf)) that "the provision of the anti-money-laundering directive whereby the information on the beneficial ownership of companies incorporated within the territory of the Member States is accessible in all cases to any member of the general public is invalid". The ruling is about beneficial-owner registers. Several countries still publish their commercial register, which names the legal shareholders and their stakes. Latvia, Estonia and Slovakia are three of them.

`scripts/second_register_evaluate.py` probed seven free sources and scored them on licence, freshness, percentages, bulk access and person identifiers (`results/second_register_evaluation.txt`): Latvia 46 and Estonia 42 of 50. Slovakia's RPVS scored 20 there; the RPO bulk export, found later, is a different source, the full commercial register with deposits.

<details>
<summary>Every register surveyed, open and closed</summary>

| Country | Register and file | Licence (as stated by the publisher) | Size | Updated | Percentages | Join key to GLEIF | Status in LinkMap |
|---|---|---|---|---|---|---|---|
| United Kingdom | Companies House PSC snapshot | Open Government Licence v3.0 | 1,014,829 companies in the store (`results/schema_counts.json`) | daily snapshot, 2026-12-01 used | bands | RA000585 + company number | built (`linkmap.rl`) |
| Latvia | Enterprise Register, `members.csv`, `beneficial_owners.csv`, `register.csv` on data.gov.lv | CC0 1.0 | 167,489 companies | daily | exact, from shares times nominal value | RA000423 + 11-digit code | built (`linkmap-lv.rl`) |
| Estonia | e-Business Register open data: `osanikud` (shareholders), `kasusaajad` (beneficial owners), `lihtandmed` (basic data) | CC BY 4.0: the download page links "License information" to the CC BY 4.0 legal code | 34,095,414 + 28,040,831 + 18,730,316 bytes zipped; 382,250 entities | daily; files of 2026-12-03 used | exact (`osaluse_protsent`) | RA000181 + 8-digit code (30,710 LEIs) | built (`linkmap-ee.rl`), page at `/ee` |
| Slovakia | Register of Legal Entities (RPO) bulk export: `batch-init` snapshot plus `batch-daily` changes | CC BY 4.0: every RPO API answer carries "medzinárodnú verejnú licenciu Creative Commons Attribution License (cc-by) 4.0" | init snapshot 2026-11-07: 23 files, 951,699,263 bytes gzipped; 26 daily files after it | daily | deposit shares, a stand-in | RA000526 + 8-digit IČO (7,230 LEIs) | built (`linkmap-sk.rl`), page at `/sk` |
| Slovakia | RPVS, register of public-sector partners (OData at rpvs.gov.sk/opendatav2) | no licence statement on the service root | only firms contracting with the state | live | none, beneficial owners only | IČO | not built: no percentages, no licence |
| Ukraine | Unified State Register (EDR) with founders and beneficial owners on data.gov.ua | not read: the portal refused the scripted request; OpenSanctions republishes it as CC BY-NC 4.0, which bars commercial reuse | 2,923,222 legal entities in OpenSanctions' copy | OpenSanctions gives coverage "current until 2022-02-23" | founders' capital shares in some records | RA000567 (245 LEIs) | not built: data.gov.ua answers scripted clients with a Cloudflare challenge (HTTP 403, 3 Dec), and the open file has not been refreshed since the invasion |
| Denmark | CVR beneficial owners (reelle ejere) | was open; the Danish Business Authority states "Fra denne dato vil oplysninger om reelle ejere ikke blive offentliggjort i CVR" with "Reglerne træder i kraft den 1. september 2025" | n/a | n/a | bands in the legal-owner register | CVR number | not built: beneficial owners closed since 1 Sep 2025; the CVR bulk API needs a registered user (HTTP 401 in `results/second_register_evaluation.txt`) |
| Armenia | Multi-sector beneficial ownership register (e-register.am), published as BODS | no licence found for the data | per-company JSON downloads; Open Ownership lists "API: not available" | records last updated 09 July 2026 per Open Ownership | percentages in BODS declarations | n/a | not built: no bulk file |
| Nigeria | CAC PSC register (bor.cac.gov.ng), BODS-based | public search, bulk download still a stated plan in its OGP commitment | n/a | n/a | bands over 5% | n/a | not built: no bulk file found |
| Kenya | BRS beneficial ownership e-register | not public; its OGP commitment targets an open register by January 2027 | n/a | n/a | n/a | n/a | not built: closed |
| Norway | Brønnøysund Enhetsregisteret | NLOD | 211 MB bulk, no owners | daily | the shareholder register is not an open bulk file | org number | not built |
| Czechia | public register XML per court (dataor.justice.cz) | no explicit licence | about 500k companies | yearly | shareholder stakes as free text; the beneficial-owner register closed to the public in 2022 | RA000163 | not built |
| France | INPI RBE | access restricted to legitimate interest since 2024 | n/a | n/a | not public | n/a | not built |

Open Ownership's bulk site (https://bods-data.openownership.org/) publishes only two sources today, GLEIF and the UK PSC register, both dated 2025-03-11 (`results/bods_evaluation.txt`). The Denmark source it once listed returns "Not Found".

</details>

### Other countries, by LEI

`linkmap-global.rl` (20,492,288 bytes, `results/global_build.txt`) screens companies in any country that have an LEI, through their declared parents. It takes every legal entity in the GLEIF Golden Copy (3,514,651 LEIs, 235 legal-address countries, 3,279,320 outside GB, `results/global_entities_per_country.txt`) and keeps the 186,774 that have a parent, a child or a list edge, with 261,903 `CONSOLIDATES` edges and OFAC, UK and EU list matches. Each entity in a parent chain is checked against the three lists.

- **101 LEI entities have a listed parent in their GLEIF chain, 100 of them outside the UK.** The listed parents' regimes are OFAC 92, UK 17 and EU 9 (an entity can count under more than one), from 39 distinct listed parents (`results/global_listed_parent_counts.txt`). By country: RU 47, CY 8, VG 5, NL 5, SG 4, CH 4, KY 3, AE 3, LU 3, then 16 more (`results/global_top_countries.txt`). The parents with the most entities below them are PJSC Lukoil (17), VTB Bank (14), AFK Sistema (9), Swiru Holding AG (8) and Gazprombank (6).
- Examples on `/entity`: LUKOIL INTERNATIONAL GmbH (Austria, `5299007PQV6X4DPL9Y20`), where the SDN entry for Lukoil quotes Lukoil's LEI; NAYARA ENERGY SINGAPORE PTE. LIMITED (`2549002AK79F82L58C28`), whose Indian parent is on the UK and EU lists and not on OFAC; Banco VTB Africa S.A. (Angola, `254900F23AOTVJF93825`), listed by OFAC itself with a listed parent; GPB (Schweiz) AG (`52990002BY85ORK97W78`), consolidated by Gazprombank.
- **No percentages.** GLEIF Level 2 says who consolidates whom in its financial statements and never gives a shareholding. A listed consolidating parent indicates control, but the OFAC 50% rule needs ownership of 50% or more, so the OFAC verdict reads CONTROL INDICATED, PERCENTAGE UNKNOWN, never BLOCKED. The UK and EU tests count control, so the same parent is evidence for them, still to be confirmed against ownership records.
- **Parity.** `scripts/global_parity.py` compares every column of the entity, parent-chain, listings and ruling statements for 100 random LEIs, 20 with a MATCH-strength listing, the 5 page examples and 10 outside the screening graph: 135 of 135 equal, no page errors (`results/global_parity.txt`).

<details>
<summary>LEI matching guards, stores and commands</summary>

A name match counts as strong (MATCH) under the UK rules (exact normalised names, entity entries only, a primary name rather than an alias only) when one list entry carries the name, it has 2 or more tokens, the list entry's address countries do not exclude the LEI's legal-address country, and exactly one LEI carries the name. The last guard is new for the global layer, because 3.5M names collide more than 1M UK ones. A valid LEI quoted in the list entry (SDN remarks, UK "Legal Entity Identifier" text or EU identification numbers, passing the LEI check digits) is an identifier match: OFAC entries quote 174 LEIs, the UK list 5 and the EU list 3. Anything weaker stays a LEAD. The store holds 854 OFAC, 571 UK and 642 EU edges, of which 309, 60 and 55 are MATCH (`results/global_list_matches.txt`). Recall is the cost: VTB Bank's UK entry stays a LEAD because two LEIs share its name, and Gazprombank misses the UK list because the UK spells it as one token.

| Store | Contents | Size | Committed |
|---|---|---|---|
| `linkmap-global.rl` | 186,774 LEIs with a parent, a child or a list edge, 261,903 `CONSOLIDATES` edges, list nodes and edges | 20,492,288 bytes | yes |
| `data/work/linkmap-global-full.rl` | All 3,514,651 LEIs, the same edges | 267,739,136 bytes | no (over GitHub's 100 MB file limit) |

An LEI outside the screening graph has no parent, no child and no list edge, so its memo is its own record and three NO LISTING FOUND verdicts. The browser uses 32 LEI-sorted shards plus a manifest, 9,618,346 bytes in all (`results/global_shard_stats.txt`); the page follows the parents across shards, loads the closure into the WASM engine and runs the same four `queries/global_*.cypher` files as the CLI. Entity counts by legal-address country: IN 416,042, US 366,694, IT 265,057, DE 261,309, GB 235,331, NL 202,604 (`results/global_entities_per_country.txt`).

```sh
python3 scripts/global_extract.py
python3 scripts/build_global.py
python3 scripts/global_counts.py
python3 scripts/global_memo.py 5299007PQV6X4DPL9Y20
python3 scripts/global_memo.py "nayara energy singapore"
python3 scripts/build_global_shards.py
python3 scripts/global_parity.py
relate --database linkmap-global.rl --read-only --param lei='"2549002AK79F82L58C28"' -c "$(cat queries/global_screen.cypher)"
```

`global_extract.py` writes the Level 1 and Level 2 tables to `data/work/gleif/global/`, `build_global.py` matches the lists and writes both stores, and `build_global_shards.py` writes `web/public/global/shards`. The scripts need `relate-db` and the list files the UK build writes in `data/work`.

</details>

### Latvia

Latvia's Enterprise Register publishes every SIA (limited company) member with the number of shares and their nominal value, so LinkMap turns that into an exact percentage per owner. Files: `members.csv` (shareholders), `beneficial_owners.csv` (declared beneficial owners, no percentage) and `register.csv` (every legal entity), CC0 1.0, regenerated daily; the import used the 2026-12-02 files (hashes in `results/lv_import_counts.txt`).

From `results/lv_counts.txt`: 171,791 companies (167,489 Latvian-registered and 4,302 foreign corporate shareholders) and 163,714 persons; 184,828 `OWNS` edges with exact percentages (168,685 from persons, 16,143 from companies); 14,066 two-hop chains; 201,068 declared beneficial-owner edges. Verdicts with every blocker, including name-only person leads: OFAC blocked 8, UK owned or controlled 7, EU owned or controlled 11. With company blockers and birth-month-matched persons only: OFAC 2, UK 1, EU 0. Examples: SIA "SAHIN" (40103836713) is 100% owned by SIA "FALCON INTERNATIONAL", which OFAC lists by its Latvian registration number; SIA "TransBaltic OIL" (40103552058) is 100% owned by BNK (UK) Limited, a UK designation. 0 of 7 UK verdicts change when exact percentages replace integer bands. Browser and CLI memos agree on 50 of 50 random companies and 26 of 26 with a verdict (`results/lv_web_parity.txt`).

<details>
<summary>Latvia: schema, matching rules, build and merge</summary>

- `Company {number, name, status, external, jurisdiction}`. `number` is the 11-digit code. A foreign corporate shareholder gets `LVX` plus a hash of its normalised name, `external: true` and `jurisdiction: 'foreign'`.
- `Person {key, name, birth_year, birth_month, nationality, residence}`. Birth day, month and two-digit year come from the masked personal code (`ddmmyy-*****`); the year is set only when `yy` is greater than 26, since the century digit is masked. New-format codes (starting `32`) carry no birth date.
- `OWNS {pct, shares_lo, shares_hi, notified_on, basis}`. `pct` is the owner's nominal capital over the company's total, with LVL converted to EUR at the fixed rate 0.702804 when a company mixes currencies. `shares_lo` is the floor and `shares_hi` the ceiling of `pct`, so the band arithmetic still works and stays conservative.
- `BENEFICIAL_OWNER {registered_on}`. Latvia defines a beneficial owner as an owner of more than 25% or a controller, so these edges never feed a 50% verdict; they are leads. Declared beneficial owners who match OFAC with a birth month: Aivars Lembergs (GLOMAG), of 4 companies, and Pjotrs Avens, an alias of Petr Aven (RUSSIA-EO14024), of 5 entities. Neither holds shares in `members.csv`, so no 50% verdict follows.

Matching uses the UK build's rules plus four: registration numbers (an 11-digit number followed by `(Latvia)` in OFAC remarks, numbers in UK designations that name Latvia, EU identifications coded `LV`; OFAC yields 7, of which 6 are in the register); company names with diacritics folded and Latvian legal forms dropped; a name match from a Latvian company dropped when the list entry's address countries exclude Latvia or every list name carries a foreign legal form (117 OFAC, 86 UK and 84 EU edges dropped); and person names tried in both orders, since `members.csv` writes the surname first (151,426 forename-first names come from the beneficial-owner file). OFAC birth dates come from `DOB` in the SDN remarks and EU dates from `eu_births.csv`; UK person edges are name-only.

```sh
python scripts/import_lv.py
python scripts/lv_counts.py
python3 scripts/build_lv_shards.py
relate --database linkmap-lv.rl --read-only --mode envelope --param number=40103836713 "$(cat queries/ofac_50.cypher)"
relate serve --mcp stdio --database linkmap-lv.rl --read-only
```

`import_lv.py` downloads to `data/raw/lv/` if missing and rebuilds `data/work/linkmap-lv.rl` from scratch each run; it needs the list files the UK build writes. `lv_counts.py` writes `results/lv_counts.txt`, `results/lv_four_regime_counts.txt` and the verdict TSV, running the queries as committed at `HEAD` by default (`--queries-ref worktree` uses the working copy). `build_lv_shards.py` writes `web/public/lv/` (36 shard files, 9,981,912 bytes, and 23 name files, 2,275,563 bytes) and `results/lv_shard_stats.txt`.

**Merging with the UK store.** The keys cannot collide (11-digit Latvian numbers, 8-character Companies House numbers). Treat `(jurisdiction, number)` as the key and give Latvian nodes the id prefix `CLV`. 266 foreign shareholders of Latvian companies have a normalised name equal to a Companies House name, 257 of them unique to one UK company, holding 316 Latvian companies; re-pointing those `LVX` nodes gives UK-to-Latvia chains from the same `OWNS*1..6` walk. Name equality is a lead, to confirm with GLEIF LEIs before adding the edge. The list nodes are the same entries in both stores (same `sdn_id`, `uk_id` and `list_id`) and merge on those keys.

</details>

### Estonia

Estonia's e-Business Register publishes the shareholders (`osanikud`) of every private limited company with the stated percentage of each holding, and the declared beneficial owners (`kasusaajad`) of every entity, under CC BY 4.0 (attribution: Estonian e-Business Register, Registrite ja Infosüsteemide Keskus). The import used the files of 2026-12-03 (URLs, sizes and SHA-256 hashes in `results/ee_import_counts.txt`). Since 1 November 2024 the open files carry no personal codes and no birth dates; each person has a stable `isikukood_hash` that joins a shareholder to the same person's beneficial-owner row, so person list matches are name-only leads.

From `results/ee_counts.txt`: 331,367 companies (326,185 Estonian and 5,182 foreign corporate shareholders, top countries FI 798, US 368, LV 344, SE 292, LT 280, GB 253) and 298,399 persons; 394,034 `OWNS` edges with exact percentages (348,965 from persons, 45,069 from companies); 45,245 two-hop chains; 413,581 declared beneficial-owner edges. Verdicts with every blocker: 54 companies, OFAC blocked 32, UK owned or controlled 7, EU owned or controlled 16. With company blockers only, or birth-date-matched persons: 0. Every Estonian verdict rests on a person's name alone, mostly common names, so each is a lead. OFAC quotes 11 Estonian registration numbers, none in the current register: the companies have been deleted. The UK list quotes one, Virmavia OÜ (14720672, UK RUS2248), whose one shareholder has the exact name of UK designation RUS2259 under the same regulations; the memo says UK: owned or controlled, directly designated (`results/ee_memo_example.txt`). Browser and CLI memos agree on 50 of 50 random companies and 54 of 54 with a verdict, with 0 page errors (`results/ee_web_parity.txt`).

<details>
<summary>Estonia: schema and build</summary>

- `Company {number, name, status, external, jurisdiction, country, foreign_id}`. `number` is the 8-digit registry code. A foreign corporate shareholder gets `EEX` plus a hash of its country and own code, `jurisdiction: 'foreign'`, `country` (ISO 3166 alpha-2) and `foreign_id`, the code the Estonian register quotes for it (5,123 of 5,182 carry one). The cross-border join reads that code.
- `Person {key, name, nationality, residence}`, keyed by `isikukood_hash`.
- `OWNS {pct, shares_lo, shares_hi, notified_on, basis}`. `pct` is `osaluse_protsent`. Joint ownership (`ühisomand`) lists each co-owner with the whole holding, so each gets `pct` divided by the number of co-owners, `shares_lo` its floor and `shares_hi` the ceiling of the whole holding. 23 rows with no percentage use the nominal amount over the company's total.
- `BENEFICIAL_OWNER {registered_on, method}`, current rows only; never feeds a 50% verdict.
- List edges built with the Latvia rules in `scripts/crossborder_common.py`, Estonian legal forms (OÜ, AS, MTÜ) dropped.

```sh
python3 scripts/ee_import.py
python3 scripts/ee_counts.py
python3 scripts/ee_build_shards.py --out web/public/ee
python3 scripts/ee_web_parity.py
python3 scripts/memo.py 14720672 --database linkmap-ee.rl
```

`ee_import.py` downloads to `data/raw/ee/` if missing, rebuilds `data/work/linkmap-ee.rl` and copies it to `linkmap-ee.rl`; it and the count and parity scripts need `relate-db` because they reuse the UK matching helpers. Shards: 68 files, 29,302,458 bytes; name index 43 files, 3,776,887 bytes (`results/ee_shard_stats.txt`). Extra queries: `queries/ee_foreign_owners.cypher`, `queries/ee_declared_beneficial_owners.cypher`.

</details>

### Slovakia

Slovakia's Register of Legal Entities (RPO) publishes, in bulk, the members of every company and the deposit (`vklad`) each paid in, under CC BY 4.0. LinkMap turns each deposit into a share of the company. These are deposit shares, not stated stakes: in a Slovak s.r.o. a member's share follows the deposit unless the articles say otherwise, and the register does not carry the articles. The import used the init snapshot of 2026-11-07 and 26 daily files to 2026-12-03 (`results/sk_import_counts.txt`). The file has no birth dates and no beneficial owners, so every person match is a name-only lead.

From `results/sk_counts.txt`: 411,651 companies (398,079 with jurisdiction SK, which includes unresolved members, and 13,572 foreign corporate owners, top countries CZ 4,505, unknown 2,057, DE 834, AT 822, NL 582, US 537, HU 529, GB 500) and 353,534 persons; 520,590 `OWNS` edges (463,288 from persons, 57,302 from companies). OFAC quotes 8 Slovak IČOs and all 8 are in the store, matched by number. From `results/sk_four_regime_counts.txt`: 52 companies have a verdict with every blocker (OFAC blocked 39, UK 4, EU 10, UN 0). With company blockers only, 8 (OFAC 4 and EU 4), and those rest on company names whose legal forms differ from the list entry, so each is a lead. The other 44 rest on a person's name alone: Hotel Holding s.r.o. (45946892) is on the OFAC list by its IČO, and its member Marian Kočner (60% of deposits) matches the OFAC entry KOCNER, Marian [GLOMAG] by name. All 4 UK verdicts stay above 50% on exact percentages. Browser and CLI memos agree on 50 of 50 random companies and 52 of 52 with a verdict (`results/sk_web_parity.txt`).

<details>
<summary>Slovakia: schema and build</summary>

- `Company {number, name, status, external, jurisdiction, country, foreign_id}`. `number` is the 8-digit IČO. A Slovak corporate member is joined by the IČO its row quotes (31,438 rows), else by a name only one live company has (2,231); 1,226 stay unresolved with an `SKU` key. A foreign corporate member gets `SKX` plus a hash of its country and own code or name; 644 of 22,541 foreign rows quote the owner's code.
- `Person {key, name, residence}`, keyed by folded name plus municipality: two people with one name in one town are one node, one person in two towns is two.
- `OWNS {pct, shares_lo, shares_hi, notified_on, basis}`. `pct` is the member's current deposit over the sum of current deposits (`basis: 'deposit'`). A joint-stock company whose only member row says sole shareholder gets 100% (`basis: 'sole shareholder'`, 2,687 companies). Deposits in Slovak crowns are converted to euros at the fixed rate first. 837 companies have members but no deposits and get no `OWNS` edges.

```sh
python3 scripts/sk_import.py
python3 scripts/sk_counts.py
python3 scripts/sk_build_shards.py --out web/public/sk
python3 scripts/sk_web_parity.py
```

Source: https://frkqbrydxwdp.compat.objectstorage.eu-frankfurt-1.oraclecloud.com/susr-rpo/, a `batch-init` snapshot (23 files, 951,699,263 bytes gzipped, `results/sk_import_counts.txt`) plus `batch-daily` change files. Shards: 84 files, 23,287,759 bytes; name index 53 files, 4,977,355 bytes (`results/sk_shard_stats.txt`). Extra query: `queries/sk_foreign_owners.cypher`.

</details>

### Across borders

`scripts/crossborder_chains.py` counts a link when the owner is identified in one country's register by its own registration number and the company it holds is in another's (`results/crossborder_chains.txt`). GLEIF Level 1 carries each LEI's registration authority and number; LinkMap joins on RA000585 (Companies House), RA000423 (Latvia), RA000181 (Estonia) and RA000526 (Slovakia). Estonian rows carry a foreign owner's own code and country, which join directly; Slovak rows carry the country but rarely the code, so 416 Slovak rows join because the name is held by exactly one company in that country's register and carry the name-only caution.

It keeps 1,339 links. Into Slovakia: GB→SK 393, EE→SK 38, LV→SK 17; out of Slovakia: SK→GB 44, SK→EE 14. 1,529 companies are held through a cross-border link, and 52 chains cross two borders, for example BØLTI UK HOLDING LTD holds 0.08% of Bolt Technology OÜ in Estonia, whose chain reaches Bolt Services SK s.r.o. in Slovakia. The join is a report, not one merged graph.

</details>

## The Investigator and MCP

<details>
<summary>The tools and how to connect an agent</summary>

LinkMap gives an agent two ways in: the Investigator, a server of eight fixed tools over the graph, and raw MCP, where the agent writes its own Cypher.

### The Investigator: eight fixed tools

`agent/server/server.py` is an MCP server. Each tool runs Cypher files from `queries/` with parameters, and no tool accepts Cypher from the model. Every answer names the Cypher file, the parameters and the register row and list entry ids, so a judge can rerun any claim by hand. The client brings its own model and key, and the server calls no model.

Setup, Python 3.10 or newer:

```
python3 -m venv .venv-agent
.venv-agent/bin/pip install -r agent/server/requirements.txt
```

The server loads `linkmap.rl` (about 2.4 GB of memory, 4 seconds) from a private scratch copy, never opens `linkmap.rl` for writing, and deletes the copy on exit. Use absolute paths; the client starts the server itself.

- **Claude Code:** `claude mcp add linkmap-tools -- $PWD/.venv-agent/bin/python $PWD/agent/server/server.py --toolset graph`
- **Claude Desktop:** add this block to `claude_desktop_config.json` (Settings, Developer, Edit Config) and restart.
- **Cursor and Kiro:** the same block in `.cursor/mcp.json` or `.kiro/settings/mcp.json`. Any MCP client over stdio works.

```json
{
  "mcpServers": {
    "linkmap-tools": {
      "command": "/ABSOLUTE/PATH/linkmap/.venv-agent/bin/python",
      "args": ["/ABSOLUTE/PATH/linkmap/agent/server/server.py", "--toolset", "graph"]
    }
  }
}
```

Then ask, for example: "Under the OFAC 50 Percent Rule, is Aricom Treasury Uk Limited (06296371) blocked? Show the chain and cite the register rows."

| Tool | What it answers | Cypher it runs |
|---|---|---|
| `search_company` | A company by number or by name | `agent/server/cypher/company_by_number.cypher`, `queries/search_company.cypher` |
| `ownership_chain` | Chains up to the ultimate owners, effective stake bands, control without shares | `queries/ownership_chains.cypher`, `queries/effective_ownership.cypher`, `queries/control_paths.cypher` |
| `sanctions_rulings` | OFAC, UK and EU verdicts, aggregate bands, blockers with chains, the witness | `queries/ofac_50.cypher`, `queries/uk_owned_or_controlled.cypher`, `queries/eu_owned_or_controlled.cypher`, `queries/witness.cypher` |
| `why_blocked` | Every path from a listed party down to the company, a register row id per hop and the list entry id at the top | the regime query, `agent/server/cypher/listed_paths.cypher` |
| `what_if_designate` | Which companies become blocked under the OFAC rule if one more party were listed | `queries/ofac_50_all.cypher` with `scripts/what_if.py`, in a transaction always rolled back |
| `loops` | Circular ownership through the company: loops of 2 and 3 companies, and of 4 to 14 | `web/queries/ownership_loops.cypher`, `queries/ownership_loops_long.cypher` |
| `declared_parents` | Direct and ultimate parents GLEIF declares for the company's LEI | `queries/declared_parents.cypher` |
| `chain_gaps` | Where each chain stops (foreign owner, past 6 hops) and the company's register flags | `queries/incomplete_branches.cypher`, `queries/psc_flags.cypher` |

The query files are the ones the memo, the site and the CLI run, and the verdict labels come from `scripts/sanctions_verdicts.py`. The four files under `agent/server/cypher/` only look up a company, its direct owners, the register fields of an edge, and the listed-party paths used for citations. Every result has one envelope:

```json
{"tool": "why_blocked", "source": "linkmap.rl", "cypher_file": ["queries/ofac_50.cypher", "..."],
 "params": {"number": "17337405", "regime": "ofac"},
 "source_record_ids": ["ofac:50817", "psc:17337405<-11156466@2026-07-13"], "result": {"...": "..."}}
```

Source record ids: `psc:<owned><-<owner>@<notified_on>` is one PSC register row (the owner is a company number, or for a person the register key of normalised name, birth year and month); `ofac:<SDN id>`, `uk:<UK list id>` and `eu:<EU list id>` are list entries; `gleif:<LEI>` and `gleif_rr:<child LEI>-><parent LEI>:<direct|ultimate>` are GLEIF records; `companies_house:<number>` is a company record. To rerun a result by hand:

```
relate --database ./linkmap.rl --read-only --param number='"17337405"' "$(cat queries/ofac_50.cypher)"
```

`scripts/agent_ab_mcp_check.py` starts both servers through the official `mcp` Python client, lists the tools and calls each one, checking every result for `cypher_file`, `params` and `source_record_ids` (`results/agent_ab_mcp_check.txt`).

### The A/B

[The A/B](#the-ab-one-model-with-and-without-linkmaps-graph-tools) runs one model through the same frozen questions with these eight tools and without them.

### Raw MCP: the agent writes Cypher

`relate serve` exposes the store over MCP, read-only, with no writer lease. Relate v1.5.0, where this was recorded, offers two tools, `read_cypher` (`statement`, `parameters`, `timeout_seconds`) and `get_schema`. Run from the repo root, or put the absolute path in `--database`.

```
relate serve --mcp stdio --database ./linkmap.rl --read-only --safe
```

- **Claude Code:** `claude mcp add linkmap -- relate serve --mcp stdio --database ./linkmap.rl --read-only --safe`
- **Kiro** (`.kiro/settings/mcp.json`), **Cursor** (`.cursor/mcp.json`, or `~/.cursor/mcp.json` for every project) and **Claude Desktop** (`claude_desktop_config.json`, with the absolute store path) take the block in `agent/mcp.json`:

```json
{
  "mcpServers": {
    "linkmap": {
      "command": "relate",
      "args": ["serve", "--mcp", "stdio", "--database", "./linkmap.rl", "--read-only", "--safe"]
    }
  }
}
```

To install the skill, copy `agent/SKILL.md` to `.claude/skills/linkmap/SKILL.md` or `.kiro/skills/linkmap/SKILL.md`. It gives the schema, the safe way to open the store and ten recipes, each run against `linkmap.rl` with the row count it returned; `scripts/agent_pack_check.py` reruns them and exits non-zero on any difference (`results/agent_pack_check.txt`). Relate's own skill installs with `relate skill install [--agent NAME]`, which copies its bundle (SKILL.md and its reference files) into each detected agent's skills directory; `list`, `check` and `remove` worked when tested with `HOME=/tmp/skillhome`.

`results/mcp_transcript.txt` records a real session (`python3 scripts/mcp_transcript.py`): four analyst questions with the exact tool calls and answers, a write attempt that returns "Only MATCH queries are allowed for read-query", and an unbounded read that `--safe` rejects. `python3 scripts/mcp_demo.py` reproduces three worked questions over JSON-RPC with no client library (`results/mcp_questions.txt`):

1. **Does anyone cross 25% in 00186222 only through companies?** Mrs Francine Mary Meggett Jeffs, 56.25-100% across 2 chains, confirmed, as under [Bands](#bands).
2. **Is 01573317 blocked under OFAC, and owned or controlled under the UK regime?** OFAC blocks KALA PENSION TRUST LIMITED at 75-100% through one chain from KALA LIMITED, which matches the SDN list by exact registration number. The UK query returns no row, because no single designated person holds more than 50% or controls it.
3. **Which company is "selvic shipping", and what does its memo say?** 01295372, SELVIC SHIPPING SERVICES LIMITED. Mr Alexey Maximchuk owns 56.25-100% through one chain. OFAC returns no row. The UK query says owned and controlled through M9 LOGISTICS LIMITED, which holds voting rights over 50% and matches the UK list by name, so it is a lead.

<details>
<summary>Safe mode, in detail</summary>

`--read-only` is the fence: no statement can change the store. `--safe` is a second policy on the statement shape, checked before anything runs. In relate 1.5.0 it refuses `CREATE` or `MERGE` of a new named node without a label; a `MATCH` read whose final `RETURN` or `WITH` has no `LIMIT` and no reducing aggregate such as `count(*)` (`collect()` does not count); and a remote `--load` source. It judges shape, not effect, so a labelled `MATCH ... DELETE` passes it, and only `--read-only` stops that. The statements in `queries/` are bounded by a company number, not by `LIMIT`, so under `--safe` an agent appends a `LIMIT`. `results/cypher_gate.txt` records, for every statement, whether `--safe` accepts it as written, with `LIMIT` appended, or refuses it; only recipe 7 and `queries/ownership_rings.cypher` are refused even with `LIMIT`, as whole-graph statements for the CLI.

```
$ relate --database ./linkmap.rl --read-only --safe --mode envelope 'MATCH (p:Company) DETACH DELETE p'
semantic error: WriteOnReadOnlyAccessDatabase: No write operations are allowed on this database. The database is in read-only mode on this Neo4j instance.
$ relate --database ./linkmap.rl --read-only --safe --mode envelope 'MATCH (p:Company) RETURN p.name AS n'
syntax error: SafeModeViolation: This statement is not allowed in safe mode: an unbounded read (`MATCH … RETURN` or `MATCH … WITH` without `LIMIT`). ...
$ relate --database ./linkmap.rl --read-only --safe --mode envelope 'CREATE (n {a:1})'
syntax error: SafeModeViolation: This statement is not allowed in safe mode: CREATE or MERGE of a new node `n` without a label. ...
$ relate --database ./linkmap.rl --read-only --safe --mode envelope 'MATCH (p:Company) RETURN count(p) AS n'
{"columns":["n"],"columnTypes":["INTEGER"],"rows":[{"n":1014829}],"truncated":false,...}
```

Each refusal exits with code 6. `--read-only=live` is refused for a `.rl` file ("live freshness (WAL follow) is only supported for native directory databases"), so the live check clones the store into directory form first.

</details>

</details>

## The A/B: one model with and without LinkMap's graph tools

`scripts/agent_ab_run.py` runs one model through 60 frozen questions twice, with the same system prompt and a 10-turn limit; only the tool list differs. The graph arm gets the eight tools (`--toolset graph`). The flat arm (`--toolset flat`) gets the lookup a compliance desk has without a graph: `sanctions_list_search`, a name or number search over the OFAC, UK and EU lists, and `psc_direct_owners`, the raw PSC rows for one company. A flat-arm model can still walk a chain one lookup at a time.

The question set is `evals/agent_ab/questions.jsonl`; its sha256 is pinned in `evals/agent_ab/questions.sha256`, and the runner refuses a changed file. 60 questions, 18 of them negatives:

| Type | Positive | Negative | Answer checked in code |
|---|---|---|---|
| `ofac_verdict` | 9 | 6 | blocked, possibly blocked or not blocked |
| `ofac_band` | 5 | 0 | lower and upper aggregate, within 0.5 points |
| `ofac_blockers` | 4 | 0 | the set of company numbers counted in the aggregate |
| `uk_verdict` | 4 | 3 | owned or controlled, possibly, or not |
| `eu_verdict` | 5 | 3 | owned or controlled, possibly, or not |
| `loop_members` | 5 | 2 | the set of other companies in the loop |
| `declared_parents` | 5 | 2 | the set of parent LEIs |
| `what_if` | 5 | 2 | the set of companies newly blocked |

The answer key never comes from the graph tools. `scripts/agent_ab_build_set.py` reads the raw PSC snapshot (33 zips) in plain Python and applies `scripts/ownership_rules.py`, which agrees with the store on every verdict (`results/rule_store_check.txt`) and with the 18 rule fixtures. Loops come from strongly connected components of the raw share edges, parents from the raw GLEIF files. The store supplies one input only, which parties are listed, frozen in `evals/agent_ab/seeds.json` and shared by both arms. `results/agent_ab_build_set.txt` lists every question with its key.

Both arms say "not blocked" correctly when nothing is there, almost always. The flat arm fails where the answer sits above the first owner: it said "not blocked" for q20, CARGOLOGICAIR LTD. (09468908), which is blocked two hops up. The graph misses are what-if questions (q29, q32 and q42) where the agent named too few companies, or the wrong ones. The two runs cost $0.83 each on AWS credits, smoke tests included.

**Which store the A/B ran on.** The transcripts were recorded on 9 Dec against today's store, and the answer key was built the same day with today's listed parties. `scripts/agent_ab_rescore.py` checks all 30 verdict questions against `results/four_regime_verdicts.tsv`: 0 differ, and rescoring the stored answers gives the same counts (`results/agent_ab_rescore.txt`). An earlier run on the 3 Dec store gave 59 and 58 against 42 and 42; it was replaced because later rule changes moved 13 of its 30 verdicts.

**Citation check.** `scripts/citecheck.py` reads the 240 final answers and, with no model calls, resolves every record each one cites (PSC rows, company numbers, list entries, LEIs, GLEIF relationships, answer companies, percentages and share bands stated in the text) and checks that the record says what the answer claims. With LinkMap, both models cited 524 records: 523 resolve and 507 say what was claimed (96.8%). Without it, 304: 301 resolve and 287 say what was claimed (94.4%). 15 of the 34 that do not are a list entry from the wrong regime, such as a UK listing cited for an OFAC question, and the graph tool invites that by returning all three regimes' ids. 4 are ids no record has, all from GLM-5, 3 of them without the graph (`results/citecheck.txt`).

<details>
<summary>Run the A/B yourself: dry run, cost estimate, your own key</summary>

```
.venv-agent/bin/python scripts/agent_ab_run.py --dry-run
```

This replaces the model with a scripted oracle and runs everything else for real: both MCP servers over stdio, every tool call, the transcripts and the scoring (`results/agent_ab_dryrun.txt`, transcripts in `results/agent_ab/dryrun/`). The graph oracle scores 60 of 60, which says the eight tools agree with the independent key on every question; it is not a model score. A fixed list-lookup policy in the flat arm scores 28 of 60, with 2 of 11 sanctions cases two or more hops from a listed party.

```
.venv-agent/bin/python scripts/agent_ab_run.py --estimate --price-in <USD per million input tokens> --price-out <USD per million output tokens>
```

This reads the dry-run transcripts and prints the calls and tokens a real run should take, an expected figure and a ceiling (`results/agent_ab_estimate.txt`). It calls nothing.

The runner talks to any OpenAI-compatible chat completions endpoint with tool calls:

```
export LINKMAP_AB_BASE_URL=...
export LINKMAP_AB_MODEL=...
export LINKMAP_AB_API_KEY=...
.venv-agent/bin/python scripts/agent_ab_run.py --limit 3
.venv-agent/bin/python scripts/agent_ab_run.py
```

- Amazon Bedrock: `LINKMAP_AB_BASE_URL=https://bedrock-mantle.<region>.api.aws/v1`, a Bedrock API key (or `AWS_BEARER_TOKEN_BEDROCK`), and a model id the endpoint lists at `GET /v1/models`.
- Anthropic: `https://api.anthropic.com/v1`, an Anthropic key, a current Claude model id.
- OpenAI: `https://api.openai.com/v1`. Models that refuse `max_tokens` take `LINKMAP_AB_MAX_TOKENS_FIELD=max_completion_tokens`; models that refuse a temperature take `LINKMAP_AB_TEMPERATURE=` (empty).

Flags: `--arm graph|flat|both`, `--limit N`, `--max-turns` (default 10; on the last turn the model is told to answer), `--max-tokens`. A run writes its summary to the file `--summary` names (the two committed runs are `results/agent_ab_summary_deepseek-v3.2.txt` and `results/agent_ab_summary_glm-5.txt`), else `results/agent_ab_summary_<model>_first<N>.txt` with `--limit`, and each question's full transcript to `results/agent_ab/<model>/<arm>/<id>.jsonl`. The flat arm needs the processed lists and register rows under `data/work/`, which are not in git; the graph arm needs only `linkmap.rl`.

Limits: `what_if_designate` covers the OFAC rule only. `ownership_chain` follows 1 to 4 share hops, as the memo does; the sanctions queries go to 6, and the key has no hop limit. Every question sits within those limits. The listing join is the same in both arms and in the key, so a wrong name match there would be wrong everywhere.

</details>

## Which companies are newly blocked since yesterday's lists

`scripts/list_diff.py` answers the question from Michael Hunger's [relate-ideas](https://github.com/jexp/relate-ideas): which of my counterparties became exposed with this morning's list update? It downloads today's OFAC SDN and UK Sanctions List, diffs them against an older copy, and reruns the store's own ownership screens to list the UK companies that are newly blocked or newly unblocked.

### Run it

```bash
./setup.sh
python3 -m venv .venv-diff && .venv-diff/bin/pip install relate-db==1.6.0
.venv-diff/bin/python scripts/list_diff.py --since 2026-12-09
```

`--since <day>` compares against the copy saved on that day in `data/work/forecast_lists/<day>/`. Each run saves its own download there, so a daily run always has yesterday's copy to diff against. Without `--since`, the older side is the copy the store was built from (`data/raw/`, 1 Dec), and the answer covers everything since the build. The output goes to `results/list_diff.txt`.

Lists on 10 Dec, parsed with the store's own parsers: the OFAC SDN gained 33 entries and lost none since 9 Dec, and the UK list did not change. On the full store, none of the 33 changes matches a party in the store, so no company is newly blocked or unblocked (`results/list_diff.txt`). On 9 Dec, measured against the store's 1 Dec copy, the OFAC SDN had gained 34 and lost 57 and the UK list had gained 17; 4 store parties matched changed OFAC SDN entries, and still no company changed its answer (`results/list_diff_since_store.txt`). The run takes about a minute after `./setup.sh`.

### What it does

1. It parses both days with the parsers the store build uses (`build_sanctions.py`, `build_uk_sanctions.py`, `person_matching.py`) and compares entries by list id (OFAC `ent_num`, UK `UniqueID`). An entry can be added, removed, or changed (same id, new names, numbers or birth dates).
2. It matches each added entry to parties in the store:
   - a company by the UK company number in the entry,
   - a company by an exact normalised name of two or more words, found through the store's full-text index,
   - a person by an exact normalised name and a birth month and year inside the entry's precise date of birth, found through the `Person.key` index.

   The new edge carries the same fields as the store's own list edges: candidate count from the newer list, alias only or not, match strength. The store's `STRONG` predicate (`scripts/ofac50.py`) then decides whether it blocks. Two list entries sharing one name and birth month stay weak, the same as in the build.
3. A removed entry loses every store edge pointing at it. A changed entry keeps its existing edges and gains matches for its new names or numbers only.
4. All edits run inside one relate-db transaction on a copy of the store. `queries/ofac_50_all.cypher` and `queries/uk_owned_or_controlled_all.cypher` run before and after the edits, and then the transaction rolls back. The file records how many what-if nodes were left after rollback (0).

### Tested on a made-up store

`scripts/list_diff_check.py` builds a nine-company store and two days of made-up lists: a person added by name and birth month, a company by UK number, a company by unique name, two entries sharing one name and birth month, an entry that matches nobody, a removal, and a UK entity added by number. It expects exactly 00000001, 00000003 and 00000008 newly blocked under OFAC, 00000004 newly unblocked, and 00000006 newly owned under the UK test. It gets all four sets right (`results/list_diff_check.txt`). CI runs it in the `explain-gate` job on Linux, with no store download.

### Limits

- New matches skip four guards the build applies after matching: the nationality check (`nationality_check.py`), the common-name test (`common_name_guard.py`), the OFAC country guard, and the first-and-last-name rule (`middle_name_match.py`). The file names every newly matched party so a reviewer can check it before acting.
- A person is found only when the register name, lower-cased, equals the list name. Accents and apostrophes the Person key drops are missed.
- Only companies already in the store can become blocked. A newly listed company outside the store owns nothing the store knows about.
- The EU and UN lists are not diffed.

### Why there is no daily CI job

The diff itself runs anywhere, but the matching and the screens need the 102 MB store and relate-db. The scheduled `live-sync` job in `live.yml` has neither and runs in under five minutes. The diff runs as a local daily command instead. The made-up-store test runs in CI on every push.

## Query without cloning

<details>
<summary>The commands</summary>

Relate can open a store straight from its URL, with no clone and no download step:

```bash
relate --load https://d1y65om90qxwqj.cloudfront.net/stores/linkmap-lv.rl "MATCH (c:Company) RETURN count(c) AS companies"
relate --load https://d1y65om90qxwqj.cloudfront.net/stores/linkmap-ee.rl "MATCH (c:Company) RETURN count(c) AS companies"
relate --load https://d1y65om90qxwqj.cloudfront.net/stores/linkmap-sk.rl "MATCH (c:Company) RETURN count(c) AS companies"
```

Measured with Relate 1.5.0 on a Mac on 9 Dec (`results/no_clone_timing.txt`, written by `scripts/no_clone_timing.py`):

| Store | Size | `--load <url>` | curl, then open read-only | Peak memory |
|---|---|---|---|---|
| Latvia | 27 MB | 6.2 s | 8.5 s | 674 MB |
| Estonia | 61 MB | 10.3 s | 10.6 s | 1,098 MB |
| Slovakia | 46 MB | 9.3 s | 9.7 s | 1,185 MB |

Both ways gave the same answer for each store. `--load` fetches the file to a temporary copy, loads it into memory and deletes the copy, so nothing is left on disk.

The UK store is 102 MB, and the download is most of its time. Measured the same way on 9 Dec, `--load` took 204.5 s and curl plus a local open took 196.0 s, of which the open was 4.6 s; the download ran at 0.5 MB/s on that connection (`results/no_clone_timing.txt`). Both gave the demo company's OFAC answer, blocked at 75.00% to 100.00%. For the UK store, use `./setup.sh`, which downloads once and checks the sha256:

```bash
relate --load https://d1y65om90qxwqj.cloudfront.net/stores/linkmap.rl --param number='"03818835"' "$(curl -s https://raw.githubusercontent.com/ashutosh887/linkmap/main/queries/ofac_50.cypher)"
```

</details>

## UK public contracts

<details>
<summary>The join and its numbers</summary>

`scripts/contracts_join.py` joins every UK public contract award since 2016 (Contracts Finder from 2016, Find a Tender from 2021) to the store by Companies House number. Every number below is in `results/contracts_counts.txt`.

- **No award went to a company with an OFAC, UK or EU verdict.** Across 702,373 awards (447,094 on Contracts Finder, 255,279 on Find a Tender), 50,950 suppliers carry a Companies House number, 22,789 of them are in the store, and none is among the 186 companies with a verdict under any regime, settled or possible (`results/contracts_counts.txt`, `results/four_regime_counts.txt`). A name check on suppliers with no usable number finds none either.
- **18,990 awards went to 2,280 companies whose controlling chain ends at a company registered outside the UK.** Every hop holds more than 50%, and the top owner is off the Companies House register with no PSC data above it. That is 10.0% of the 22,789 suppliers in the store. Single-supplier awards of £100m or less among them add up to £29.6bn over 15,876 awards, with a median award of £148,192. A list lookup says "not blocked" for all of them; LinkMap says INCOMPLETE. For 320, the GLEIF layer names a declared parent.
- The owners with the most supplier companies below them are Vinci SA (27), Accenture plc (20), Tetra Tech, Inc. (16), Veolia Environnement SA (15), ACS (14), Bouygues SA (14), Cch Sp Jco Limited (14, Jersey) and DCC plc (13). Most of the set is large listed groups. The point is not that they are suspect: a screen that stops at the UK border cannot tell them apart from a company whose foreign parent is listed, and LinkMap says so.

Example: CARE LINE HOMECARE LIMITED (03571286) won 239 care contracts, for example [this one](https://www.contractsfinder.service.gov.uk/Notice/a9fca594-2f0c-40a4-8ea7-345699d7b9f7) (£47,742.24). Its chain runs six hops, each 75% or more, through CITY AND COUNTY HEALTHCARE GROUP LIMITED, C&C BIDCO, C&C HOLDCO, C&C MIDCO and C&C TOPCO to Cch Sp Jco Limited (Jersey, 132681), which is outside the PSC regime. CNA INSURANCE COMPANY LIMITED (00000950) won three Hampshire County Council insurance contracts in March 2025 ([one notice](https://www.contractsfinder.service.gov.uk/Notice/9ae62567-7996-4d3b-bf90-2a6c126acf34), £69,552), through CNA EUROPE HOLDINGS LIMITED (03526047) to CNA Financial Corporation (Delaware, 662910).

<details>
<summary>Contracts: method, hand checks, limits and the graph import</summary>

**Why the bulk files.** The Contracts Finder search API returns at most 100 releases a page and stops after 12 pages for any one date window, and answers HTTP 429 with `Retry-After: 120` after about a dozen requests a minute, so it gives roughly a year of awards per hour. The Open Contracting Partnership publishes the same OCDS data as yearly files under the same licence. `scripts/contracts_bulk_download.py` takes Contracts Finder 2016 to 2026 and Find a Tender 2021 to 2026 from the registry (604 MB in about five minutes), and `scripts/contracts_download.py` takes the days after the registry's last retrieval from the APIs in one-day windows, splitting any window that reaches the 12-page cap (none did). Raw files go to `data/raw/contracts/` (git-ignored).

**Supplier numbers.** Suppliers carry a Companies House number as an OCDS party identifier with scheme `GB-COH`, and on Find a Tender sometimes in `additionalIdentifiers` beside a `GB-PPON` number. Share of award-supplier rows with a usable number: Contracts Finder 24.7% and Find a Tender 21.9% over all years, rising to 34% and 46% in 2026 after the Procurement Act 2023 notices began in February 2025.

**Method.**

1. `scripts/contracts_extract.py` writes one row per award and supplier to `data/work/contracts/award_suppliers.csv`, keeping awards with status `active` and the newest release of each (ocid, award id).
2. Numbers are normalised: spaces, dots, dashes and slashes removed, upper case, a `GB-COH-` prefix dropped, digits padded to 8, a letter prefix kept with the digits padded to 8 characters (`SC12345` becomes `SC012345`). Anything else (`TBC`, `None`, `IP22981R`) is not usable.
3. Value is `award.value`, else the sum of `contracts[].value` with that award id. Each award counts once. Only GBP is summed; 1,371 Find a Tender awards in other currencies are counted, not converted, and 34,201 have no value.
4. `scripts/contracts_join.py` opens `linkmap.rl` read-only and runs the store's own verdict statements through `scripts/four_regimes.py`. For each supplier it runs `queries/incomplete_branches.cypher` and `queries/contracts_incomplete_controlling.cypher`, which walks only `OWNS` edges of more than 50% up to 6 hops to an external company with no incoming `OWNS` edge.
5. `scripts/contracts_owner_countries.py` reads `country_registered` (else `place_registered`, else `legal_authority`) from every corporate PSC record, so an owner is "registered outside the UK" only when the register says so.

```bash
python3 scripts/contracts_bulk_download.py
python3 scripts/contracts_download.py --source cf --first 2026-10-25 --last 2026-12-03 --workers 1 --pause 4
python3 scripts/contracts_download.py --source fts --first 2026-11-18 --last 2026-12-03 --workers 1 --pause 5
python3 scripts/contracts_extract.py
python3 scripts/contracts_owner_countries.py
python3 scripts/contracts_join.py
python3 scripts/contracts_handcheck.py --numbers 00000950 02579852 05115229 03571286 00093792 02295904 --parents 03526047 04051772 03365601 07832198 08794967 02339826
```

`contracts_join.py` needs `relate-db`. Outputs: `results/contracts_counts.txt` (every count), `results/contracts_matches.txt` (awards to a company with a verdict; header only, because there are none), `results/contracts_incomplete.txt` (one row per supplier whose chain ends at an external company, `owner_kind` `outside_uk`, `uk` or `placeholder`) and `results/contracts_handcheck.txt`.

**Hand checks**, read on Companies House and the notice pages on 3 Dec 2026 (`results/contracts_handcheck.txt`):

| Supplier | Notice | Notice names the supplier and number | Companies House chain matches the store |
|---|---|---|---|
| CNA INSURANCE COMPANY LIMITED, 00000950 | Contracts Finder, £69,552 | Yes | Yes, to CNA Financial Corporation, Delaware |
| INSIGHT DIRECT (UK) LTD, 02579852 | Find a Tender 105971-2026, £14,741.47 | Yes, with PPON PVDG-2635-GTLY | Yes, to Insight Enterprises Inc, Delaware |
| ALLEN LANE LIMITED, 05115229 | Contracts Finder, £150,000 | Yes | Yes, four hops to Cpl Resources Limited, Ireland |
| CARE LINE HOMECARE LIMITED, 03571286 | Contracts Finder, £47,742.24 | Yes | Yes, six hops to Cch Sp Jco Limited, Jersey |
| VINCI CONSTRUCTION UK LIMITED, 02295904 | Find a Tender 077068-2026, £10,187.59 | Yes, with PPON PBXL-9667-CZWP | Yes, to Vinci SA, France |
| INTACT INSURANCE UK LIMITED, 00093792 | Contracts Finder, £17,344.88 | **No.** The page today names only Ecclesiastical Insurance Office Plc (00024869); the OCDS record holds an earlier award to "Royal and Sun Alliance" with number 00093792 | Yes, three hops to 2283485 Alberta Ltd, Canada |

An amended Contracts Finder notice can keep an earlier award in the OCDS record that the page no longer shows; 3,620 of 438,095 notices (0.8%) carry more than one award id.

**Limits.** 23.5% of award-supplier rows carry a usable number, so three suppliers in four are reached only by the exact name check. 28,159 numbered suppliers are not in the store, because no company owns them or is owned by them. Stated values are not money paid: a framework states its ceiling once for all its suppliers, and two awards state £1 trillion; the counts file gives several sums, the median and the three largest values with URLs. 1,334 awards appear on both portals; combined counts include those twins. 278 suppliers' chains end at a UK-registered owner whose number is not in the 1 Dec snapshot (Mitie Group plc's PSC records give `SC19230`, the store keys it unpadded) and 148 at a placeholder number; both are reported apart from the headline. The store pads every all-digit number to 8 characters, foreign ones included, so `662910` reads `00662910`.

**Adding contracts to the store.** `scripts/contracts_import.py` runs `scripts/contracts_import.cypher` to add `(:Buyer)-[:AWARDED]->(:Award)-[:AWARDED_TO]->(:Company)`, only for awards with a supplier in the store. `queries/contracts_for_company.cypher` lists one company's awards (median 0.1 ms on the full variant), and `queries/contracts_awards_downstream.cypher` the awards won by everything a company owns or controls within 6 hops. Tested on copies under `data/work/contracts/`, never on `linkmap.rl`:

| Variant | Awards | Buyers | AWARDED_TO | Store after `relate clone` | Increase |
|---|---|---|---|---|---|
| All years, titles and names on notice | 121,991 | 8,855 | 154,968 | 114,491,392 bytes | 20,434,944 (21.7%) |
| All years, no titles, no names on notice | 121,991 | 8,855 | 154,968 | 107,606,016 bytes | 13,549,568 (14.4%) |
| From 2023, no titles, no names | 75,922 | 6,442 | 100,611 | 103,026,688 bytes | 8,970,240 (9.5%) |
| From 2024, no titles, no names | 60,179 | 5,406 | 81,168 | 101,556,224 bytes | 7,499,776 (8.0%) |

The store in use was built from the last variant and holds 60,180 awards, 5,405 buyers and 81,176 `AWARDED_TO` (`results/schema_counts.json`); the survey rows were measured before that build.

GitHub refuses files over 100 MiB (104,857,600 bytes), so only the two "from" variants fit (`results/contracts_import*.txt`).

</details>

</details>

## Neo4j Browser, drivers, GDS and Aura

`relate serve` speaks Bolt, so Neo4j Browser and the official drivers connect to `linkmap.rl` without an export.

### Neo4j Browser

```
relate serve --database ./linkmap.rl --read-only --bolt 7687 --auth neo4j:linkmap
```

Wait for `Bolt enabled on 127.0.0.1:7687.` (about 5 s); the server listens on 127.0.0.1 only. Open https://browser.neo4j.io/?connectURL=bolt://neo4j@localhost:7687, choose `bolt://` rather than `neo4j://`, and enter the password `linkmap`. Recent Chrome asks before an https page may reach `localhost` (Local Network Access); allow it.

In the Queries panel, press Upload and pick `scripts/bolt/linkmap_saved_queries.csv`. A LinkMap folder appears with 20 saved queries: five graph pictures (the chain behind 32 Dental Care, 07387595; the OFAC 50% path to Robinbest, 02873779; the owner of CEVA Ground Logistics UK, 01544410, on its designation date; the John Lewis loop; the 14-company Clarion loop), three `:param number` setters, and 12 statements from `queries/`. Any company number works with `:param number => '<number>'`. All 17 runnable queries pass against the store (`results/saved_queries_check.txt`). `python3 scripts/bolt/browser_saved_queries.py` rebuilds the CSV in Browser's export format; `node scripts/bolt/browser_shots.mjs` and then `python3 scripts/bolt/optimise_png.py assets/readme/*.png` retake the screenshots, with the Local Network Access check turned off by Chromium flags.

![The OFAC 50% path to Robinbest (02873779) in Neo4j Browser](assets/readme/neo4j-browser-50-percent-02873779.png)

<details>
<summary>Three more Neo4j Browser screenshots</summary>

![Saved query ofac_50 run for 02873779 in Neo4j Browser](assets/readme/neo4j-browser-saved-queries.png)

![The 25% chain to 32 Dental Care (07387595) in Neo4j Browser](assets/readme/neo4j-browser-chain-07387595.png)

![The designation of JSC Russian Railways and the owner of 01544410 in Neo4j Browser](assets/readme/neo4j-browser-designation-01544410.png)

</details>

### Drivers, HTTP, push and pull

- **Driver.** `scripts/bolt/bolt_check.mjs` reads the store with the official `neo4j-driver` 6 over Bolt 5.4 (server agent Relate/1.6.0), counts the nodes and runs the designation query for 01544410 (`results/bolt_check.txt`).
- **HTTP Query API.** `relate serve --database ./linkmap.rl --http <port> --read-only --safe --auth linkmap:demo` hosts Query API v2. A bounded read returns HTTP 200; an unbounded read and a write return HTTP 400; a request with no credential returns 401. A memo statement over `POST /db/neo4j/query/v2` returns rows equal to the CLI's (`scripts/relate_http_check.py`, `results/relate_http_check.txt`). Without `--auth`, relate writes a token file next to the store.
- **Push and pull.** `scripts/bolt/neo4j_roundtrip.py` pushes the ownership closure of Robinbest (02873779) into Neo4j Community 2026.10.2 in Docker with `relate push`; a second push creates 0 and updates 11. `relate pull` brings it back into a new store, node and relationship counts match (2 Company, 1 Person, 3 Sanctioned, 3 LISTED_AS, 2 OWNS) and the memo verdicts are identical (`results/neo4j_roundtrip.txt`). `relate push` in 1.5.0 sends `application/vnd.neo4j.query.v1.2`, which Neo4j 2026.10 accepts; we did not test it against older Neo4j servers. Neo4j Community cannot store vector properties, so the script drops `name_vec` from a temporary copy; no memo statement reads it.

### Graph algorithms and the notebook

Relate has no algorithm library, so `scripts/graph_algorithms.py` reads the 1,029,922 `OWNS` rows (1,028,325 distinct owner-to-company edges) through `relate-db` and runs networkx (`results/graph_algorithms.txt`).

- 229,824 ownership groups. The largest has 56,244 companies and people.
- Strongly connected components contain all 759 loop companies from the Cypher loop query, plus 32 in loops of 4 to 14 companies that the 2- and 3-company query misses. The largest holds 14 Clarion Events and PSPA holding companies, and `queries/ownership_loops_long.cypher` confirms it in Cypher.
- 3,897 foreign owner nodes, owning 4,361 companies, carry a placeholder registration number such as NONE, N/A or 00000000. The builder keys each on number, name and country of registration, so the largest is Society or Corporation of Lloyd's with 39 companies, and none has an incoming edge (`results/graph_algorithms.txt`). Keyed that way, no key holds two different owner names (`results/placeholder_owners.txt`).

`scripts/bolt/neo4j_gds.py` pushes two scopes to Neo4j Community with the free GDS plugin: the 791 companies on an ownership loop and the largest ownership group (66,543 nodes on the build before the 4 Dec rebuild, which `results/neo4j_gds.txt` records). `gds.scc` returns the same 369 strongly connected components as networkx on that build's whole store (a component can hold more than one of the loops counted in `results/ownership_rings.txt`), and the `gds.pageRank` top 10 matches networkx in order (`results/neo4j_gds.txt`).

`notebooks/linkmap_tour.ipynb` runs the same steps through the Python client and draws the paths with `neo4j-viz` (`results/notebook_check.txt`). Run `pip install -r notebooks/requirements.txt`, then `jupyter lab notebooks/linkmap_tour.ipynb`.

![The 14-company Clarion and PSPA ownership loop, drawn with neo4j-viz](assets/notebook/clarion-14-company-loop.png)

### Aura

Nothing here has touched Aura. `scripts/bolt/aura_push.py` and `scripts/bolt/aura_check.py` ran end to end against a local Neo4j Community 2026.10.2 in Docker (`results/aura_prep.txt`). The Latvian store pushed with every node and relationship count matching and a second push creating 0. `aura_check.py` ran the 16 memo statements on two Latvian companies in both engines: 31 identical, 1 different, the difference being the old one-designation-away statement hitting Relate's evaluation budget locally (since rewritten, see `results/budget_sweep.txt`). The whole UK store was not pushed; its Neo4j size is modelled in that file and marked as modelled.

## How LinkMap uses Relate

<details>
<summary>Each Relate feature and where the code uses it</summary>

The [summary above](#how-it-uses-relate) gives the mode, why it was chosen and the upstream work in short.

### Every Relate feature in use

Every Relate feature LinkMap uses. Timings were measured on Relate v1.5.0; the store, the memos and the page were rechecked on v1.6.0 on 9 and 10 Dec. Each result file starts with the command that wrote it.

| Relate feature | What LinkMap does with it | File | Proof |
|---|---|---|---|
| Single-file `.rl` store | The whole UK graph (1,014,829 companies), the GLEIF screening graph and three national registers ship as single files a judge downloads or clones and opens | `linkmap.rl`, `linkmap-global.rl`, `linkmap-lv.rl`, `linkmap-ee.rl`, `linkmap-sk.rl` | `results/store_info.json`, `results/graph_counts.txt`, `results/schema_counts.json` |
| `relate import` from CSV, typed `neo4j-admin` headers | Builds each store in one streaming pass | `scripts/build_graph.py` (`run_import`), `scripts/build_global.py`, `scripts/import_lv.py` | `results/graph_counts.txt`, `results/global_build.txt`, `results/lv_import_counts.txt` |
| `relate import` with a typed vector column and from Parquet | Loads name vectors at import time instead of through `LOAD CSV` afterwards: 3.7x faster on a 100,000-company slice, and the store is 18,432,000 bytes against 123,158,528 | `scripts/relate_import_check.py` | `results/relate_import_check.txt` |
| `relate clone` | Compacts a store after a write session, and copies a `.rl` file into a directory store for live follow | `scripts/expand_store.sh`, `scripts/relate_live_check.py` | `results/relate_live_check.txt`, `results/relate_issue_repros.txt` (R4) |
| `relate info` | Reads store metadata without opening it | `scripts/relate_issue_repros.py` | `results/relate_issue_repros.txt` (R4) |
| CLI read-only opens, `--mode envelope`, `--param`, exit codes | Every memo statement and every agent recipe | `scripts/memo.py`, `agent/SKILL.md` | `results/agent_pack_check.txt` |
| `LOAD CSV` with `--load-csv-dir` | Loads person and company name vectors in 15,000-row files | `scripts/person_matching.py`, `scripts/hybrid_search_build.py` | `results/person_matching.txt`, `results/hybrid_search_build.txt` |
| Range indexes, plus the id indexes `relate import` creates | Keyed lookups by company number, person key, LEI | `scripts/build_graph.py` (`INDEX_STATEMENTS`) | `results/explain_gate.txt` (every keyed statement plans with no missing-index notice) |
| Full-text index (`standard-folding`) and `SEARCH ... FULLTEXT INDEX` | Company name search in the CLI | `scripts/create_indexes.cypher`, `queries/search_company.cypher`, `queries/search_company_hybrid.cypher` | `results/search_timing.txt`, `results/hybrid_search_eval.txt` |
| Vector index with a `WITH [...]` filter and `SEARCH ... VECTOR INDEX ... WHERE` | Person-to-list matching on a name vector, filtered by birth month | `scripts/person_matching.py` | `results/person_matching.txt` |
| Hybrid search: `SEARCH ... COMBINE (...) USING WRRF` (preview `hybrid-search`) and the stable `CALL { ... UNION ALL ... }` fusion | Company name search fusing full-text and an INT8 trigram vector: 96.0% top-1 and 100% top-5 on 200 queries against 88.0% and 95.5% for full-text alone, at a median 1,096 ms against 2,862 ms | `scripts/hybrid_search_build.py`, `scripts/hybrid_search_eval.py`, `scripts/hybrid_search_wrrf_check.py` | `results/hybrid_search_build.txt`, `results/hybrid_search_eval.txt`, `results/hybrid_search_wrrf_check.txt` |
| Variable-length and cyclic patterns (`*1..5`, `*0..12`), list comprehensions, `reduce` | The OFAC 50% rule, UK and EU ownership tests, GLEIF parent chains, ownership loops | `queries/ofac_50.cypher`, `queries/uk_owned_or_controlled.cypher`, `queries/global_screen.cypher`, `queries/ownership_rings.cypher` | `results/ofac50_counts.txt`, `results/ofac_faq401_check.txt`, `results/independent_walk.txt` |
| Temporal values (`date`, `duration`) | Owners as of a date, transfers after a designation | `queries/owners_as_of.cypher`, `queries/post_designation_transfers.cypher` | `results/explain_gate.txt` |
| `EXPLAIN`, plan operators and planner notifications | A gate that plans every statement in `queries/` and fails on a write, an unknown label or relationship type, or a missing search index | `scripts/explain_gate.py`, `scripts/cypher_gate.py` | `results/explain_gate.txt`, `results/relate_explain_fixture.txt`, `results/cypher_gate.txt` |
| `--safe` | Reported per statement by the gates; the MCP entry runs with it | `scripts/explain_gate.py`, `agent/mcp.json` | `results/explain_gate.txt`, `results/mcp_transcript.txt` |
| Schema procedures `db.schema.nodeTypeProperties`, `relTypeProperties`, `visualization`, `SHOW INDEXES`, `SHOW PROCEDURES` | Writes a tiny store per committed store with the same labels, types, properties and indexes, so CI can plan every statement without the store file (102,264,832 bytes, `results/store_info.json`) | `scripts/relate_fixture.py`, `scripts/relate_fixture.sh` | `results/relate_explain_fixture.txt` (same verdict on every statement as the real stores) |
| Relate in CI (official install script, `DO_NOT_TRACK`, read-only store) | The EXPLAIN gate on fixtures, then on the committed stores | `.github/workflows/ci.yml` | `results/relate_explain_fixture.txt`; the GitHub run itself |
| `relate serve --mcp stdio --read-only` | An agent asks questions of the store in its own Cypher | `agent/mcp.json` | `results/mcp_transcript.txt`, `results/mcp_questions.txt` |
| `relate serve --http`: HTTP Query API v2 | A memo statement over `POST /db/neo4j/query/v2`, typed values, a READ transaction, rows equal to the CLI's, write and auth refusals | `scripts/relate_http_check.py`, `scripts/explain_gate.py` | `results/relate_http_check.txt` |
| `relate serve --bolt` with `neo4j-driver` and Neo4j Browser | The same store in Neo4j tools | `scripts/bolt/bolt_check.mjs` | `results/bolt_check.txt`, `results/saved_queries_check.txt` |
| `--read-only=live` on a directory store | A reader sees a new list entry change a verdict 238 ms after another process writes it, the basis of a list-change watch | `scripts/relate_live_check.py` | `results/relate_live_check.txt` |
| Python client `relate-db`: transactions and rollback | The designation what-if, rolled back every time | `scripts/what_if.py` | `results/what_if_check.txt` |
| Python client behind an MCP server of eight fixed tools | The Investigator: agent tools that return the Cypher file and the source rows with each answer | `agent/server/server.py` | `results/agent_ab_mcp_check.txt` |
| Python client and `neo4j-viz` in a notebook | Chains, the OFAC path, loops and the what-if, drawn | `notebooks/linkmap_tour.ipynb` | `results/notebook_check.txt` |
| WASM build `@relate/relate-wasm` in a module worker | The memo, console, what-if and portfolio in the browser, from shards | `web/src/engine/engine.worker.js` | `results/web_api_parity.txt`, `results/web_api_parity_local.txt` |
| `relate push` and `relate pull` | Round trip of a closure through Neo4j Community | `scripts/bolt/neo4j_roundtrip.py` | `results/neo4j_roundtrip.txt` |
| Extensions: `relate extension`, `relate run` | The `linkmap` importer as an installable extension | `extension/`, `scripts/build_extension.py` | `results/extension_counts.txt` |
| Markdown codec (directory store) | A case file per company, one note per node, that opens in Obsidian and diffs in git | `cases/02873779/`, `scripts/case_vault.py` | `results/case_vault.txt` |
| Agent skill (`relate skill`) | Recipes an agent runs as written | `agent/SKILL.md` | `results/agent_pack_check.txt` |
| Graph algorithms over the store, checked in Neo4j GDS | Ownership groups, loops of any length, PageRank | `scripts/graph_algorithms.py`, `scripts/bolt/neo4j_gds.py` | `results/graph_algorithms.txt`, `results/neo4j_gds.txt` |

**Not used:** constraints (`scripts/relate_fixture.py` stops if a store has one), point indexes, the native Node client `@relate/relate` (the browser uses `@relate/relate-wasm`), `shortestPath` and `SHORTEST` in the screening statements (they appear only in the cross-engine tests under `scripts/diff_*.py`), and directory mode for the main store (directory stores serve only the live-follow check and the case vault).

### What the graph models

UK companies and their owners, past owners with the date their stake ended, the US, UK and EU sanctions lists with their matches, and the parents GLEIF declares for UK companies. Counts from `results/graph_counts.txt`, `results/regime_join_counts.txt` and `results/gleif_layer_counts.txt`; `scripts/verify_all.sh` checks every count below against the store (`results/verify_all.txt`).

| Nodes | Count | Relationships | Count |
|---|---|---|---|
| Company | 1,014,829 | `OWNS` (with `shares_lo`, `shares_hi`) | 1,029,922 |
| Person | 329,159 | `OWNED` (ended stakes, with `notified_on`, `ceased_on`) | 780 |
| Sanctioned (OFAC SDN) | 17,717 | `CONTROLS` (control kinds) | 175,584 |
| UKDesignated (UK Sanctions List, with `designated_on`) | 5,764 | `LISTED_AS` | 323 |
| EUDesignated (EU consolidated list) | 6,303 | `UK_LISTED_AS` | 431 |
| ListedName (one per listed name or alias of an individual, with a vector) | 25,931 | `EU_LISTED_AS` | 463 |
| LegalEntity (GLEIF) | 11,282 | `HAS_LEI`, `CONSOLIDATES` | 9,180, 14,671 |
| Flag (register statements, exemptions) | 28 | `HAS_FLAG` | 23,636 |
| Award, Buyer (UK public contracts) | 60,180, 5,405 | `AWARDED`, `AWARDED_TO` | 60,180, 81,176 |

Counts from the store in use (`results/schema_counts.json`). On the 8 Dec build, 291,398 of 1,014,823 Company nodes were foreign or unresolved owners (`results/graph_counts.txt`).



### Relate limits LinkMap works around

Reproductions: `python3 scripts/relate_issue_repros.py`, output `results/relate_issue_repros.txt`.

- The WASM build has no transactions and no statement timeout. The browser what-if writes, screens, then runs a discard statement and checks that counts and the verdict match the start (`web/src/engine/engine.worker.js`). A statement in relate-wasm cannot be timed out or cancelled ([relatedb/relate#1393](https://github.com/relatedb/relate/issues/1393)), so the console stops after 5 s, restarts the worker and reloads the company (`CONSOLE_TIMEOUT_MS`, `web/src/engine/client.ts`).
- Relate has no per-call read-only mode, and a guard that reads the statement text is unreliable ([filed upstream](https://github.com/relatedb/relate/issues/1394)). The memo console checks Relate's own EXPLAIN plan first and refuses any write operator, catalog change or procedure whose mode is not READ. The plan does not show the body of a `CALL { }` subquery, so for those the console runs the statement on a scratch copy of the tab's graph and refuses if Relate's write counters move. The text check stays as a second guard. Over 38 statements the plan guard let 0 of 23 writes through and refused 0 of 13 reads; the text check alone let 3 writes through (`web/scripts/console_guard_check.mjs`, `results/console_guard_check.txt`).
- `LOAD CSV` reads at most 8 MiB per file, so vector loads go in 15,000-row files ([filed upstream](https://github.com/relatedb/relate/issues/1276)). A typed vector column in `relate import` has no such cap (`results/relate_import_check.txt`).
- A `.rl` store written in place is much larger than a clone of the same graph, so every build ends with `relate clone`.
- The whole graph lives in memory: a read-only open of `linkmap.rl` peaked near 2 GB resident, measured on its 94,056,448-byte build before the 4 Dec rebuild (`results/relate_issue_repros.txt`, R8).
- Relate 1.5 caps output at 100 rows when it detects an agent harness. Set `RELATE_MAX_ROWS=0` when you run it under one; `setup.sh`, `scripts/crossborder_common.py` and `scripts/sanctions_verdicts.py` set it.

### The Relate extension

LinkMap ships a `linkmap` importer for `relate run`. Point `RELATE_LOAD_CSV_DIR` at the folder that holds the extracted sources (`psc_N.tsv`, `company_names.csv`, `sanctions.csv`, `uk_designations.csv` and their id files) and run it into a new store.

```
relate extension install linkmap --from extension/linkmap
RELATE_LOAD_CSV_DIR=$PWD/data/work relate run linkmap --database my.rl
relate clone my.rl linkmap.rl
```

`--max-companies N` builds a subset and `--keep-csv` keeps the staged CSVs. The files are in `extension/`, and `scripts/build_extension.py` builds the archive. The extension runs the full build, including person matching and ended stakes, and `scripts/extension_counts.py` finds its store matches the reference build on every count (verdict MATCH, `results/extension_counts.txt`). An extension cannot run the final `relate clone`, because that step needs the store path, so its store is 344.7 MB uncompacted against 92.7 MB, before the EU and GLEIF layers. `relate extension check extension/linkmap` loads it on Relate 1.6.0: the MCP handshake and its 5 tools pass (`results/extension_check.txt`).

</details>

## Testing Relate itself

**Differential tests.** LinkMap runs its queries through three engines. `scripts/diff_*.py` ran 657 statements on the Relate CLI, Relate WASM and Neo4j 2026.10.2 and triaged every difference (`results/diff_summary.txt`). That found 13 Relate 1.5.0 issues that no docs page states and no open issue reports, each with a minimal repro on all three engines (`results/diff_repros.txt`). For example, a variable-length match on a 9-node complete graph grows memory by about 3.2 GB/s, and `--timeout` does not stop it (`results/diff_trail_limits.txt`). JSON parameters nest at most 128 levels where the limitations page says 500. The files in `queries/` agree between the CLI and WASM on 38 of 39, and the 39th errors the same way on both.

**Filed upstream.** Each issue below carries a repro on Relate 1.5.0 that needs no LinkMap data. `python3 scripts/relate_upstream.py` reads each one's current state and any fix that names it from the GitHub API (`results/relate_upstream.txt`; the list is `scripts/relate_upstream.json`):

- [Relate issue: full-text search cost](https://github.com/relatedb/relate/issues/1271): full-text `SEARCH` takes time in proportion to the index size, even for a term no node holds. A maintainer opened a fix the same day, an inverted full-text index with posting lists ([relatedb/relate#1286](https://github.com/relatedb/relate/pull/1286), merged 5 Dec). We tested both of its heads in release builds and posted the numbers on the pull request: on the merged head an absent term at 300,000 nodes takes 94.5 ms against 190.2 ms on v1.5.0, with identical results on 164 statements ([comment](https://github.com/relatedb/relate/pull/1286#issuecomment-7436152117)). On that head the cost still grew with the index (`results/relate_1286_b32b141.txt`).
  A second fix keeps the built index across statements ([relatedb/relate#1304](https://github.com/relatedb/relate/pull/1304), merged 5 Dec), and a maintainer re-ran our stores on main: a term no node holds now takes about 0.03 ms after the first statement ([comment](https://github.com/relatedb/relate/issues/1271#issuecomment-7498249478)).
  On an earlier build of LinkMap's store, 1,013,613 companies, in one `relate serve` process, a name search takes a median 1,902.1 ms on v1.5.0 and 1.2 ms on Relate main (9edece2e); the first search on main takes 1,226 ms, and all 5 terms return the same companies in the same order (`scripts/search_timing_serve.py`, `results/search_timing_serve.txt`). Relate [v1.6.0](https://github.com/relatedb/relate/releases/tag/v1.6.0), released on 8 Dec, ships both fixes and names #1286 and #1304 in its release notes. A third fix, #1483, builds the index in parallel the first time it is needed; on 11 Dec, on main at b20e1e78, the first search took 386 to 402 ms against 924 to 945 ms on v1.6.0, three runs each (`results/search_timing_serve_main.txt`).
- [relatedb/relate-web#95](https://github.com/relatedb/relate-web/issues/95): the search reference says `+`, `-` and `!` change no result, but 1.5.0 refuses them. We posted the docs fix as a diff in the issue, the route Relate's CONTRIBUTING.md names for outside changes. A maintainer rechecked it on 1.6.0 and merged it in [relate-web#104](https://github.com/relatedb/relate-web/pull/104) with us as co-author.
- [relatedb/relate#1276](https://github.com/relatedb/relate/issues/1276): the 8 MiB `LOAD CSV` cap can be raised from Rust but not from the CLI, and the error does not name it. The fix adds `--load-csv-max-bytes` and names the cap in the error ([relatedb/relate#1288](https://github.com/relatedb/relate/pull/1288), merged 4 Dec, which closed the issue), and Relate v1.6.0 ships it. We tested it on 20 cases and reported two small gaps on the pull request ([comment](https://github.com/relatedb/relate/pull/1288#issuecomment-7410687296)); the maintainer filed both, and our `IN TRANSACTIONS` measurement for the import guide, as follow-ups ([reply](https://github.com/relatedb/relate/pull/1288#issuecomment-7411969303)).
- [relatedb/relate#1289](https://github.com/relatedb/relate/issues/1289): opening a folder that is not a store says "ambiguous legacy storage role … explicit offline migration required". We posted a fix as a diff in the issue, with a unit test; `cargo test -p relate-storage` passes 613 of 613 with it. A maintainer confirmed both cases on main, took our patch as the starting point and merged the fix on 8 Dec ([relatedb/relate#1426](https://github.com/relatedb/relate/pull/1426), which closed the issue). Relate v1.6.0 ships it. The error now says the folder "holds files but is not a relate store" and names the markdown snapshot format or an empty directory as the way forward ([comment](https://github.com/relatedb/relate/issues/1289#issuecomment-7498232158)).
- [relatedb/relate#1453](https://github.com/relatedb/relate/issues/1453): `datetime.truncate` keeps the input's UTC offset when the truncated time falls across a DST change, so `datetime.truncate('day', datetime('2024-03-10T12:00:00[America/New_York]'))` lands 3,600 s away from the same midnight typed directly. Found by our differential tests against Neo4j 2026.10.2, which gives `-05:00`. We posted the cause and a fix as a diff in the issue. The fix re-reads the zone at the truncated wall clock, the rule Relate's own date arithmetic uses, and with it `cargo test -p relate-core` passes 524 of 524 and clippy is clean. A maintainer fixed it on main in [relatedb/relate#1488](https://github.com/relatedb/relate/pull/1488), merged after v1.6.0, so the fix is in no release yet.

## How LinkMap is checked

The short list is [above](#how-it-is-checked). The differential tests and the issues filed upstream are under [Testing Relate itself](#testing-relate-itself).

### Every claim in one command

After `./setup.sh`, one command reruns the cheap checks against your copy of the store and `results/`:

```bash
python3 scripts/verify.py          # local store and results/ only
python3 scripts/verify.py --live   # also reads https://trylinkmap.vercel.app over plain HTTP
```

It prints one line per claim and ends with "N of N checks hold": 16 of 16 on 9 Dec, in about ten seconds (`results/verify.txt`). It exits 0 when every check holds and 1 otherwise. The output goes to `results/verify.txt`. It opens the store once, read-only, and runs every store statement in that one process.

What it checks:

- the store's sha256 and size against `results/store_info.json`
- node and relationship counts by label against `results/schema_counts.json`
- the OFAC 50% screen (`queries/ofac_50_all.cypher`) against every all-blockers line of `results/ofac50_counts.txt`, and the 109 / 34 / 75 headline against `results/facts.json`
- the demo company 03818835 (VOLGA-DNEPR UK LTD.): blocked, with no OFAC, UK or EU list match of its own, and still on the register
- the plain-Python walk in `scripts/support_set.py` against the Cypher screen, and the records that alone unblock 03818835 against `results/support_set.txt`
- the blind fixture (`tests/blind/cases.json`) and the OFAC FAQ 398/399/401, OFSI and EU fixture, each rebuilt into a fresh store and compared with `results/blind_check.txt` and `results/ofac_faq401_check.txt`
- every README number, through `scripts/readme_numbers.py`
- with `--live`: the site's `store-info.json` names the same store, and `/`, `/judges`, `/results` and `/llms.txt` show the headline recomputed on your machine and the demo company

CI runs it in the `store-smoke` job after the store download.

### Against SQL

`scripts/sql_baseline.py` runs the same OFAC 50% walk, over the same 1,029,922 ownership edges and 172 listed parties exported from the store, as recursive SQL. SQLite and DuckDB find the same 109 blocked companies and the same 127 at an upper bound of 50% or more as Relate, in every form, and once the edges are loaded SQL is faster: 4.6 ms for the unrolled statement in SQLite against 60.3 ms for Relate's statement. What SQL needed: SQLite rejects an aggregate inside a recursive CTE, so the fixpoint has to be unrolled into fixed rounds or driven from Python. DuckDB accepts `GROUP BY` in a plain recursive step but sums only the owners blocked in the same round; on this snapshot that happens to give the right answer, and on a 4-company fixture it finds 2 blocked parties where there are 4, with no error; its correct form needs `USING KEY` (DuckDB 1.3 and later) and a cycle guard; and an unbounded `UNION ALL` from a member of the John Lewis ownership loop was still producing rows after 5,000,000. Relate's cost is opening the store: a process that opens it and returns 1 takes a median 7.9386 s, which is why the page and `relate serve` keep it open (`results/sql_baseline.txt`).

### Blind rule test

A Claude agent that never opened LinkMap's code, README or site wrote 30 ownership cases from the published guidance alone: OFAC FAQs 398, 399 and 401, OFAC's 2014 guidance, OFSI section 4.1 and the EU Best Practices (Council doc. 11623/24). Ten of them are worked examples taken from that guidance. Each case gives the verdict the sources reach under OFAC, the UK test and the EU test, 174 expected verdicts in all, and where the guidance leaves a case open the case says so and records the reading it took (`tests/blind/cases.json`, fingerprinted in `tests/blind/cases.sha256`). LinkMap's Python rule (`scripts/ownership_rules.py`), its per-company Cypher statements and their store-wide forms each have 0 disagreements with the cases (`results/blind_check.txt`). To rerun it:

```
python3 scripts/rule_fixture_check.py --fixture tests/blind/cases.json --store data/work/blind_fixture.rl --previous "" --output results/blind_check.txt
```

### Mutation test

`scripts/mutation_check.py` perturbs the ownership records around the 109 blocked companies, the 18 possibly blocked and 300 random ones: it drops an edge, moves a share band, adds a cycle, splits a stake, inserts a holding company, duplicates an owner under another name form or repoints a stake to a listed party, alone and in combination. Each mutant is screened by Relate in a temporary store and by the independent walk. They agree on 19,618 of 19,642 controls and mutants. All 24 others are companies more than 6 OWNS hops below a listed party: the walk has no hop limit and the statement stops at 6 hops and 8 rounds, and cut to the same bound the walk agrees on all 24 (`results/mutation_check.txt`). The committed stores are unchanged before and after.

### EXPLAIN gate

`scripts/explain_gate.py` plans every statement in `queries/` with `EXPLAIN` on a read-only server. A statement fails on an unknown label, an unknown relationship type, a missing search index or any write operator, and six negative controls must fail. `scripts/relate_fixture.py` writes a tiny store with each committed store's exact schema, so the gate runs without the store file (102,264,832 bytes, `results/store_info.json`) and gives the same verdict on every statement as the real stores (`results/explain_gate.txt`, `results/relate_explain_fixture.txt`).

### Cypher gate

`scripts/cypher_gate.py` starts two read-only `relate serve --http` processes, one with `--safe`, and sends every statement and recipe with `EXPLAIN` in front, so nothing executes. A statement fails if it does not parse, if its plan holds a write operator (`Create`, `Merge`, `Delete`, `DetachDelete`, `SetProperty`, `RemoveProperty`, `Foreach`, `CreateIndex` and the like) or its text holds a write keyword outside a string, or if a recipe is unbounded: no `LIMIT`, no company number in a node pattern and no `--timeout`. A recipe must also pass `--read-only` and `--mode envelope`, and its recorded row count may not exceed its own `LIMIT`. Three negative controls must be rejected (`results/cypher_gate.txt`).

### CI

`.github/workflows/ci.yml` runs four jobs on every push with `DO_NOT_TRACK=1`: `typecheck` (web `npx tsc -b --noEmit`), `readme-numbers` (README, Devpost text and site sources against `results/`), `explain-gate` (Relate from the official install script, the schema fixtures from `scripts/relate_fixture.sh`, then the EXPLAIN gate on them) and `store-smoke` (downloads `linkmap.rl` from CloudFront and fails on a sha256 mismatch, then a read-only count, the EXPLAIN gate on the committed stores and the Cypher gate). The last two run on Ubuntu 24.04 and Windows Server 2025, each with Relate's own install script. The install script has given Relate v1.6.0 since 8 Dec, and the [CI run of 9 Dec](https://github.com/ashutosh887/linkmap/actions/runs/48254536105) passed `store-smoke` and `explain-gate` with it on Ubuntu and Windows. The Cypher gate is skipped on Windows, where its recipe shim does not run.

Two more workflows run apart from pushes, so a push shows only the checks it runs. `live.yml` runs daily at 03:30 UTC and by hand: it builds the site and checks that the GitHub About text, the live site and the store download agree with the repo. `macos.yml` runs the same `ci.yml` on macOS 15 when started by hand (Actions, macos, Run workflow); it is kept off pushes because on 8 Dec GitHub could not start a macOS runner for three pushes, and again on 10 Dec.

## Reproduce

**About three minutes to the first result** (on 10 Dec here: shallow clone 134 s, `./setup.sh` 48 s with the store download, `results/fresh_clone.txt`).

```
curl -sSfL https://relatedb.ai/install.sh | bash
relate --version
git clone --depth 1 https://github.com/ashutosh887/linkmap.git
cd linkmap
./setup.sh
relate --database ./linkmap.rl --read-only --mode envelope "MATCH (n:Company) RETURN count(n) AS companies"
```

The installer puts `relate` in `~/.local/bin`; add that folder to `PATH` if the shell does not find it. `./setup.sh` downloads `linkmap.rl` and checks its sha256, since the store is not in git. The query returns `1014829` (`results/schema_counts.json`). LinkMap was built on Relate v1.5.0 and rechecked on v1.6.0 on 9 and 10 Dec: `verify.py` 16 of 16 (`results/verify.txt`), page against CLI 200 of 200 (`results/web_api_parity.txt`). Counts by label and type:

```
relate --database ./linkmap.rl --read-only --mode jsonl "MATCH (n) RETURN labels(n)[0] AS l, count(n) AS n ORDER BY l"
relate --database ./linkmap.rl --read-only --mode jsonl "MATCH ()-[r]->() RETURN type(r) AS t, count(r) AS n ORDER BY t"
```

**Every cheap check, about five minutes.**

```
PYTHON=python3 scripts/verify_all.sh
```

It needs Node 20 or later, `curl` and Python 3, installs the web dependencies with `npm ci` if they are missing, prints one PASS, FAIL or SKIP line per step, writes the same lines to `results/verify_all.txt`, and exits non-zero if any step fails. Steps, in order:

1. relate is installed
2. the store opens read-only
3. the store sha256 matches `results/store_info.json`
4. node and edge counts match the expected numbers
5. `scripts/ofac50.py --all` reproduces `results/ofac50_counts.txt` and `results/sanctions_weak_matches.txt`
6. the Cypher gate passes every query and recipe and rejects 3 of 3 negative controls
7. the rule fixture (OFAC FAQ 398, 399 and 401, OFSI 4.1, EU para 63) agrees in Python and Cypher
8. `scripts/what_if_check.py` agrees on 8 of 8 parties with a clean rollback (skipped without `relate-db`)
9. `scripts/ownership_rings.py` reproduces the loop counts
10. `scripts/four_regimes.py` reproduces `results/four_regime_counts.txt` and `results/four_regime_verdicts.tsv`
11. the store holds 3,101 UK LEIs with a GLEIF parent absent from the PSC chain
12. every saved Neo4j Browser query runs read-only
13. the EXPLAIN gate on schema fixtures: every statement plans read-only, negative controls rejected
14. the Latvia, Estonia and Slovakia stores open with their company counts
15. `scripts/independent_walk.py` finds 0 disagreements (skipped without `data/raw/psc_snapshot_2026-12-01`, which is not in git)
16. web install, web typecheck and the web link check
17. a local dev server on port 5311, then `badge_check` and `interaction_check` against it; the server stops when the script exits

`PYTHON=python3 scripts/verify_all.sh --full` adds the notebook check, the Investigator's MCP handshake and the A/B oracle (set `AGENT_PYTHON` to a Python 3.10+ environment with `agent/server/requirements.txt`), and the networkx graph algorithms. The scripts need Python only to call the `relate` binary and read files; where a script needs the `relate` driver, point `PYTHON` at an environment that has it.

**Rebuild the store.** `scripts/fetch_psc.sh`, `scripts/build_graph.py`, `scripts/build_sanctions.py` and `scripts/build_uk_sanctions.py` build the PSC store; then `PYTHON=python3 scripts/expand_store.sh linkmap.rl linkmap.rl` adds the EU list and the GLEIF parents to a copy and compacts it, in about a minute. It needs `relate-db`, the EU XML (downloaded on first run) and the GLEIF files in `data/work/gleif/` (see `scripts/gleif_join.py`). Counts go to `results/eu_un_sanctions_counts.txt`, `results/regime_join_counts.txt` and `results/gleif_layer_counts.txt`. Raw downloads and intermediate files stay out of git. The other registers rebuild with the commands under [Registers and coverage](#registers-and-coverage).

**Hybrid name search.** The vector index makes the store 226,934,784 bytes, over GitHub's file limit, so it is not committed (`results/linkmap_search_store.txt`). Build it from `linkmap.rl`, then run the 200-query evaluation:

```bash
python3 scripts/hybrid_search_build.py --database data/work/hybrid.rl --copy-from linkmap.rl
relate clone data/work/hybrid.rl data/work/linkmap-search.rl
python3 scripts/hybrid_search_eval.py --database data/work/hybrid.rl
```

**Run the web app locally.**

```
cd web
npm ci
node scripts/dev_raw_gz.mjs 5311
```

Open http://127.0.0.1:5311/ and try company `01965149` (Chelsea Football Club Limited). `npm run build` writes `dist/`, with one prerendered `index.html` per route, `sitemap.xml`, `robots.txt` and `llms.txt`. The shards in `web/public/shards` and `web/public/names` come from `python3 scripts/build_shards.py`.

**Deploy.** The shards are git-ignored, so build them before any deploy. The upload set is over the 104,857,600-byte limit Vercel sets on source files for a CLI deploy, so build locally and upload the output:

```
python3 scripts/build_global_shards.py
python3 scripts/build_lv_shards.py
vercel pull --yes --environment=production
vercel build --prod
vercel deploy --prebuilt --prod
```

## Repo layout

<details>
<summary>Every folder</summary>

| Path | What it holds |
|---|---|
| `linkmap.rl` | The UK store, opened read-only by everything |
| `linkmap-global.rl`, `linkmap-lv.rl`, `linkmap-ee.rl`, `linkmap-sk.rl` | GLEIF, Latvia, Estonia and Slovakia stores |
| `queries/` | Every Cypher statement the memo, the site, the agents and the gates run |
| `scripts/` | Builds, counts, checks and the verify script; each writes a file in `results/` |
| `results/` | Every number, each file starting with the command that wrote it |
| `agent/` | `SKILL.md` (the agent skill), `mcp.json` (raw MCP entry) and `server/` (the Investigator) |
| `evals/` | Frozen sets with their checksums: hold-out, live checks, person matches, the A/B questions |
| `forecast/` | The dated forecast: `forecast.tsv`, the list entries it was checked against, the manifest, and an OpenTimestamps proof for each |
| `.devcontainer/` | The Codespace: Relate installed, the store opened and a first memo printed |
| `tests/ofac_faq401_fixture/` | 18 hand-made ownership trees from OFAC, OFSI and EU guidance |
| `cases/` | Markdown-codec case stores, one note per node |
| `extension/` | The `linkmap` importer for `relate run` |
| `notebooks/` | The `relate-db` and `neo4j-viz` tour |
| `web/public/linkmap-web.rl` | A 16 MB store from the 1 Dec browser spike, kept because `scripts/web_store_parity.py` and its results file check memos against it; the live page does not load it |
| `web/` | The site: React 19, TypeScript, Vite 7, Tailwind CSS v4, shadcn/ui, react-router, and `@relate/relate-wasm` 1.6.0 |
| `assets/` | README and notebook pictures |

<details>
<summary>The site: routes, source layout, checks and design rules</summary>

Routes: `/` (what LinkMap is, measured numbers, example companies, try it, where the database is); `/screen` and `/screen/:number` (the screening app; `/screen?company=N` and `/screen?q=text` also work); `/portfolio`; `/what-if`; `/entity/<LEI>`; `/lv`, `/ee`, `/sk`; `/how-it-works` (the store, how it uses Relate, the schema with counts, data sources); `/results` (every number with its script and output file, and the limits).

Source: `web/src/content/` typed copy and numbers; `web/src/engine/` the worker, shard closure, memo statements, verdict wording, name search and the Markdown memo (`memo_template.md`, `memo_statement.md`, which `scripts/memo.py` reads too); `web/src/screen/` the memo dossier; `web/src/country/` the shared country page; `web/build/prerender.ts` the per-route HTML, JSON-LD, sitemap, robots and llms.txt.

Checks, after `npm run build` (Playwright needs `npx playwright install chromium`): `node scripts/screening_check.mjs` (page values against `scripts/memo.py` at 390 and 1280), `ui_check.mjs`, `memo_download_check.mjs`, `link_check.mjs` (every repo path the site links to is tracked), `route_shots.mjs <dir>` (screenshots of every route at 390 and 1280), `og_image.mjs`, and `ui_audit.mjs` (axe 0 on every route at 390 and 1280).

Design rules (`web/src/index.css`): a white page set like an analyst's marked-up register extract. Ink `#18233b` for text and buttons, hairline borders `#d6dae0`, radius 4 px. Red `#b3261e` marks only the blocking path and a blocked verdict, amber `#8a4b00` marks INCOMPLETE, and marker yellow `#f3e37a` highlights the chain that blocks. Public Sans for text and the system monospace for Cypher, commands and company numbers, with tabular figures; nothing that carries meaning under 14 px; sentence case. The home page is one sentence saying what LinkMap does, one search box, example companies to try and a finished memo for VOLGA-DNEPR UK LTD., shown complete on load with no animation. Verdicts carry a word, never colour alone; every standalone target is at least 44 px.

</details>

</details>

## More limits

<details>
<summary>The rest of the limits</summary>

The main limits are [above](#limits). These are the rest.

- **The UN rule is LinkMap's reading.** The Security Council sets no ownership percentage, so the UN column applies the EU test. The committed stores leave the UN list out, and the UN cell reads "Not loaded".
- **Designation dates are UK only.** The OFAC files LinkMap reads carry no designation date. The store keeps ended stakes only for companies tied to a listed party (780 `OWNED` edges), and other companies show no history.
- **One designation away is a lower bound, not a risk score.** It shows on 72.31% of memos because any parent with 50% or more counts. It says nothing about how likely a designation is, and it accuses no party.
- **Loops are not findings.** The store cannot tell an employee trust from a filing error, and the live check covers 5 of 389 loops.
- **The 20 of 20 live check is narrow.** The 20 chains start from 12 distinct owners, and 5 of them (JST Group, Renova Group, Nord Gold, Kingston Holding, DGD Investments) account for 13 of the 20. It tests ownership links only: each PSC is Active on the live page with an unchanged band. It does not test whether an owner is the same entity as its list entry.
- **The Register of Overseas Entities is not loaded.** A company held through an overseas entity gets no verdict from that link: 12 of the 24 companies where OpenSanctions' route reaches an OFAC, UK, EU or UN party and LinkMap gives no verdict are overseas entities (`results/opensanctions_control_check.txt`).
- **Legal-form and spelling differences.** The company join needs the exact normalised primary name. An owner filed under a different spelling or legal form gets no list match: MARITIME REGISTER OF SHIPPING (UK) LTD, owned by the Russian Maritime Register of Shipping, and Oriel Resources Limited, owned by MECHEL STEEL GROUP OAO, are in the store with no verdict for this reason (`results/opensanctions_control_check.txt`).
- **An unnumbered owner spelled differently stays out.** SILPHIUM ASSET MANAGEMENT LIMITED (06952225) is filed as owned by "Libya Africa Investment Portfolio", with no registration number. The UK, EU and UN lists name "Libyan Africa Investment Portfolio". The unnumbered-owner rule needs the exact primary name, so the company is not in the store and gets no verdict (`scripts/unnumbered_owner_match.py`, `results/opensanctions_control_check.txt`).
- **Placeholder owners are keyed by name.** A foreign owner with a placeholder number (N/A, 00000000) is keyed on number, name and country of registration (`results/placeholder_owners.txt`), so two filings that spell one owner differently make two nodes.
- **CLI name search was slow to start on Relate v1.5.0.** On 3 Dec a two-word search took about 15 s wall (medians 14,724 ms and 15,242 ms, 47,490 ms for an unmatched term, 163,188 ms for search plus memo, `results/search_timing.txt`), because Relate rebuilt the full-text index each time it opened the store. A memo by company number does not pay this. Relate v1.6.0, released on 8 Dec, carries the fixes for our full-text search issue: on 11 Dec one long-lived `relate serve` on v1.6.0 answered the first search in 924 to 945 ms and every later one in about 1 ms, and Relate main (b20e1e78) cut the first to 386 to 402 ms (`results/search_timing_serve_main.txt`). The one-shot CLI has not been re-timed on v1.6.0. Browser search is a prefix match with a fuzzy fallback over 103 static name files (`results/shard_stats.txt`).
- **Browsers.** We tested the site in headless Chromium only. The interaction check ran against the live URL on 10 Dec, and Lighthouse is one mobile-emulation run on each of two pages.
- **The extension store is uncompacted.** 344.7 MB against 92.7 MB (`results/extension_counts.txt`).
- **Neo4j push is tested on one case.** The round trip covers the 02873779 closure on Neo4j Community in Docker. Whole-store push, Aura and vector properties are untested.

</details>

## Licence notes

<details>
<summary>Each source's licence</summary>

The [summary above](#data-sources-and-licences) lists each source with its snapshot date and licence.

- **UK Sanctions List.** It is the only source for UK designations since the OFSI Consolidated List closed on 28 January 2026. The gov.uk page footer says "All content is available under the Open Government Licence v3.0, except where otherwise stated" and gives no separate licence for the data files, so OGL v3.0 is assumed.
- **UN list.** The terms allow download and copy "for the User's personal, non-commercial use, without any right to resell or redistribute them or to compile or create derivative works therefrom". The committed stores do not contain it. `REGIMES=eu,un scripts/expand_store.sh` adds it locally; `results/regime_join_counts_with_un.txt` and `results/four_regime_counts_with_un.txt` are from such a build. Most UN listings are also on the EU and UK lists.
- **EU file.** Listed on data.europa.eu as "Consolidated list of persons, groups and entities subject to EU financial sanctions"; the Commission decision allows reuse with acknowledgement of the source. SHA-256 in `results/eu_un_sanctions_counts.txt`.
- **GLEIF.** GLEIF's open data page says "The data on GLEIF's website is provided under a Creative Commons (CC0) license." File URLs in `results/gleif_layer_counts.txt` and `results/global_build.txt`.
- **Estonia.** "Downloading open data requires acceptance of the license terms", and the page's "License information" link is the CC BY 4.0 legal code.
- **Slovakia.** Every RPO API answer (api.statistics.sk/rpo/v1) carries "medzinárodnú verejnú licenciu Creative Commons Attribution License (cc-by) 4.0".
- **Contracts.** Each Contracts Finder response carries `"license": "http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/"`; Find a Tender states "Notice data is available under the Open Government Licence"; the registry pages give "Publisher's license: Open Government Licence v3.0".
- **Hashes.** Every download's URL, date and SHA-256 sits in the matching import results file (`results/lv_import_counts.txt`, `results/ee_import_counts.txt`, `results/sk_import_counts.txt`, `results/global_build.txt`).

</details>
