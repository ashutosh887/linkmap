# LinkMap

LinkMap turns the UK register of People with Significant Control (PSC) into a screening memo for one company: who owns it through chains of other companies, and whether a sanctions regime treats it as blocked. Every line of the memo is a Cypher statement you can run again. The product contains no language model.

Live page: https://trylinkmap.vercel.app

Not legal advice. A lead list for a compliance analyst, every line re-runnable.

## Use case

A bank, a lawyer or a journalist who has to know who stands behind a UK company opens its Companies House page and sees the direct owners. Often the only owner shown is another company, and the chain above it has to be followed by hand. The sanctions rules make this matter in two ways.

- **The 25% rule (FATF, and the UK PSC regime).** Beneficial ownership is defined at a 25% threshold. A person who holds 50% of a company that holds 50% of the target owns 25% of the target, and the register page for the target does not show that person. FATF's guidance on beneficial ownership of legal persons describes the 25% threshold and the need to look through ownership chains: https://www.fatf-gafi.org/en/publications/Fatfrecommendations/Guidance-Beneficial-Ownership-Legal-Persons.html
- **The OFAC 50 Percent Rule.** Entities owned 50 percent or more, in the aggregate, directly or indirectly, by one or more blocked persons are themselves blocked, even when no list names them. OFAC's guidance and worked examples are in FAQ 401: https://ofac.treasury.gov/faqs/topic/1521
- **The UK test differs.** OFSI's general guidance (section 4.1.4) says: "OFSI would not simply aggregate different designated persons' holdings in a company, unless, for example, the shares or rights are subject to a joint arrangement between the designated parties or one party controls the rights of another." The UK limb is "more than 50%", or control. The memo gives both verdicts for the same graph. The guidance: https://www.gov.uk/government/publications/financial-sanctions-general-guidance/uk-financial-sanctions-general-guidance. The verbatim quotes used are in `data/work/ofsi_guidance_quotes.md`, which is not committed. The 4.1.4 text above is copied from it.

The relationships that matter are ownership with a stake band (OWNS), control without a stake (CONTROLS: right to appoint directors, significant influence, voting rights), and the link from a company or person to a sanctions-list entry.

The idea comes from Michael Hunger's relate-ideas list, under "Investigate & Expose": "Company Ownership Rings" and "Sanctions & Supply-Chain Screening". https://github.com/jexp/relate-ideas

## How it uses Relate

**Mode: single file.** The store is `linkmap.rl` at the repo root, 86.6 MB, opened with `--read-only`.

**Why this mode.** A judge, an analyst or an agent gets the whole graph by cloning the repo. There is no server to start, no credentials, and no company name leaves the machine. The same file is opened by the CLI, served read-only over MCP with `relate serve`, and its subset is loaded by the WASM build in the browser. A memo is a set of read-only statements, so a single file with no writer lease is enough.

**What the graph models.**

| Nodes | Count | Relationships | Count |
|---|---|---|---|
| Company | 1,011,214 | OWNS (with `shares_lo`, `shares_hi`) | 1,028,575 |
| Person | 327,872 | CONTROLS (control kinds) | 175,439 |
| Sanctioned (OFAC SDN) | 17,717 | LISTED_AS | 226 |
| UKDesignated (UK Sanctions List) | 5,764 | UK_LISTED_AS | 107 |
| Flag (register statements, exemptions) | 26 | HAS_FLAG | 23,594 |

Source: `scripts/build_graph.py`, `results/graph_counts.txt`.

The queries are in `queries/`: `effective_ownership`, `threshold_25`, `ownership_chains`, `control_paths`, `witness`, `ofac_50`, `uk_owned_or_controlled`, `psc_flags` and `search_company` (a full-text index on `Company.name`). Stakes are published as bands (for example 25-50%), so each chain is an interval: the product of the lower bounds and the product of the upper bounds. Chains sum per owner and cap at 100. A person is **confirmed** when the lower bound reaches the threshold and **possible** when only the upper bound does.

## Setup and run

Install Relate, then clone and run one command:

```
curl -sSfL https://relatedb.ai/install.sh | bash
git clone git@github.com:ashutosh887/linkmap.git
cd linkmap
./setup.sh
```

`setup.sh [company_number]` checks that `relate` and `python3` are present, confirms the store opens, and prints the screening memo for the company number (default `00186222`). 

Other entry points:

```
python3 scripts/memo.py 00186222
python3 scripts/search.py "selvic shipping" --pick 1
python3 scripts/mcp_demo.py
relate --database ./linkmap.rl --read-only --mode envelope "MATCH (n) RETURN count(n) AS n"
```

The browser version needs nothing: https://trylinkmap.vercel.app. It runs the same Cypher on `@relate/relate-wasm` 1.5.0 over a subset of the register (see Limits). Its source is in `web/`.

## Where the data lives

`linkmap.rl` is committed at the repo root, 86.6 MB (86,577,152 bytes), so a judge can open it without rebuilding. Rebuild steps are in `scripts/` (`fetch_psc.sh`, `build_graph.py`, `build_sanctions.py`, `build_uk_sanctions.py`); the raw downloads and intermediate files are not committed.

| Source | Snapshot | Licence |
|---|---|---|
| Companies House PSC snapshot (ownership, control, statements) | 2026-12-01 | Open Government Licence v3.0 |
| Companies House BasicCompanyData (names, numbers, status) | December 2026 | Open Government Licence v3.0 |
| OFAC SDN list and aliases | downloaded 2026-12-01 | US government work, public domain |
| UK Sanctions List (FCDO) | report date 01-Dec-2026 | Open Government Licence v3.0, assumed (see Limits) |

Full source lines and licence notes are in `data/LICENCES.md`.

## Results

Every number below comes from a script in `scripts/` that writes its output to `results/`. Rerun the script to reproduce it.

**A list lookup finds 3 of the 28 companies the OFAC 50 Percent Rule blocks through company blockers. LinkMap finds all 28, each with its chain.**
Script: `scripts/ofac50.py`. Output: `results/ofac50_counts.txt` ("company-blockers-only confirmed (lo>=50): 28", "confirmed and directly listed: 3", "confirmed, blocked but on no list: 25"). The 28 are blocked at a lower-bound aggregate of 50% or more. Another 10 are possibly blocked (upper bound only). Blockers here are companies matched to a list entry by registration number or by a strong name match.

**Of 500 frozen PSC declarations with the declared edge held out, LinkMap recovers 158 (31.6%) as confirmed through chains alone, and the other 342 as possible within the register's bands.**
Script: `scripts/eval_run.py` (set built by `scripts/eval_build_set.py`). Output: `results/eval_results.txt`, `results/eval_results.json`. The computed band overlaps the declared band for 462 of 500 (92.4%), and none was missed. The frozen set's checksum is in `evals/frozen_set.sha256`. The held-out edge was never used.

**For 460,100 companies whose register page shows only corporate owners and no person, LinkMap names a natural person at 25% or more, confirmed, for 124,042 (26.96%).** Counting possible matches as well, it names one for 239,112 (51.97%). The register page names zero persons for these companies, by construction of the population.
Script: `scripts/usefulness.py`. Output: `results/usefulness.json`, `results/usefulness.txt`. The batched statement was checked against `queries/effective_ownership.cypher` on 300 companies with 0 mismatches.

**A full screening memo runs 8 statements in 6.2 ms median** (min 5.3, max 11.9) over 50 random companies, seed 887. The witness count N (1,204,014 ownership edges) takes 591 ms once per store and is reported separately.
Script: `scripts/time_memos.py`. Output: `results/memo_timing.txt`.

**The store is 86.6 MB** (86,577,152 bytes, `ls -l linkmap.rl`). Node and relationship counts: `scripts/build_graph.py`, output `results/graph_counts.txt`.

**20 of 20 checked chains still stand on the live Companies House pages**, checked on 2026-12-01. These are seeded, frozen company-blocked entities that no list names. Script: `scripts/handcheck_live_select.py` and `scripts/handcheck_live_check.py`. Output: `results/handcheck_live.txt`, set checksum in `evals/handcheck_live_set.sha256`. See Limits for what this does and does not test.

**One graph, two laws.** Of the 42 companies with a verdict under either regime when only company blockers are used, 25 are OFAC-blocked and not owned or controlled under the UK test, 3 are both, and 4 are UK-only. Script: `scripts/sanctions_verdicts.py`. Output: `results/sanctions_verdict_counts.txt`, `results/sanctions_verdicts.tsv`.

**Sanctions join.** 46 of 91 UK company numbers parsed from SDN entries are found in Companies House and joined by exact number; 45 are not in it and are counted, not joined. Script: `scripts/build_graph.py`. Output: `results/sanctions_join_counts.txt`.

**Browser subset parity.** The subset store gives identical memos to the full store for 100 of 100 random companies and 187 of 187 screened companies. Script: `scripts/web_store_parity.py`. Output: `results/web_store_parity.txt`; subset counts in `results/web_store_counts.txt` (`scripts/build_web_store.py`).

**Name search.** Script: `scripts/time_search.py`. Output: `results/search_timing.txt` (see Limits for the wall time).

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

## Ask your own coding agent

Relate ships an agent skill. `relate skill install` copies it into every coding agent it detects (`--agent NAME` targets one; `relate skill list` shows the install state). After that, ask your own coding agent about the store in plain language, for example: "Using linkmap.rl, who owns company 00186222 and does anyone cross 25%?" The agent writes Cypher against the store with `--read-only` and `--mode envelope`, binds values as parameters, and can use `queries/` as the reference statements. The same store is available to MCP clients through the configuration above.

## How it works

1. **Build.** `scripts/build_graph.py` reads the PSC snapshot, turns each statement of control into OWNS (with a share band) or CONTROLS (no share), and loads BasicCompanyData for names. `scripts/build_sanctions.py` and `scripts/build_uk_sanctions.py` add the OFAC and UK lists.
2. **Matching.** A company is joined to a list entry by exact registration number where the entry has one that exists in Companies House data. Otherwise it is joined by an exact normalised name with a single candidate, of at least two tokens, not through an alias alone. Weaker name matches stay in the store, marked weak, and are never used as blockers.
3. **Chains.** Up to 4 OWNS hops for ownership, 6 for the OFAC test, with no repeated node on a chain. Chain stakes multiply as intervals and sum per owner.
4. **Verdicts.** The 25% rule gives confirmed or possible. The OFAC test sums over all of a blocked person's chains and over blocked intermediaries, and caps at 100. The UK test counts a single designated person's own chains only, with a control limb for the right to appoint or remove directors, significant influence or control, or voting rights over 50%.
5. **Witness.** Each stake carries the counted `k of N` relationships that establish it, so the number can be re-run as one query.
6. **Register flags.** PSC statements such as "no registrable person" or "steps to find the PSC not completed", super-secure records and exemptions are Flag nodes shown on the memo (counts in `results/psc_flags_counts.txt`).
7. **Search.** A full-text index on `Company.name` finds the company; fixed Cypher takes over after that.

The browser page (`web/`) runs the same statements in the tab on a 159,638-company subset, with no server and no keys.

## Limits

- **Bands, not exact stakes.** The register publishes bands, so results are intervals. Confirmed uses lower bounds and is conservative; many results are possible only (68.4% in the hold-out).
- **Person-name matches are leads.** A person is matched to a list entry by name only, and Person identity inside the store is a normalised name plus birth year and month, so two people can collapse into one node and one person can split into two. Treat these as leads, never as identities.
- **Exact-id company matches are matches.** A company matched by registration number is a match. A company matched by name is a lead. 45 of 91 SDN numbers and 5 of 16 UK numbers do not exist in Companies House data and are not joined (`results/sanctions_join_counts.txt`).
- **UK designated list licence.** The UK Sanctions List page says "All content is available under the Open Government Licence v3.0, except where otherwise stated" and gives no separate licence for the data files. OGL v3.0 is an assumption, not a statement from the publisher.
- **Browser subset.** The page holds 159,638 of 1,011,214 companies, chosen by `scripts/build_web_store.py` (owners of every selected company at any depth, plus all screened companies and the example chips). Any company works through the CLI and MCP.
- **CLI name search is slow to start.** A name search takes about 6 s wall (median 6.1 to 6.3 s for two-term matches in `results/search_timing.txt`, up to 12.8 s for unmatched terms) because the full-text index is rebuilt each time the store opens. A memo by company number does not pay this.
- **The 20 of 20 live check is narrow.** The 20 chains start from 12 distinct owners, and 5 of them (JST Group, Renova Group, Nord Gold, Kingston Holding, DGD Investments) account for 13 of the 20, so it is mostly a handful of blockers. It tests ownership links only: that each PSC is Active on the live page with an unchanged band. It does not test whether an owner is the same entity as its sanctions-list entry. It is the only check against something outside the snapshot, and it covers 20 companies.
- **Hold-out is not independent.** The 158 of 500 comes from the same register as the declarations; a company that also declares its parent chain is the favourable case (`results/eval_results.txt`). The direct-only baseline scores 0% on the hold-out because the declared edge is removed, which is true by construction and says nothing about LinkMap.
- **Foreign owners end the chain.** A foreign parent has no register entry above it, so a chain stops there. 66,423 of the 460,100 corporate-only companies have no complete chain within 4 hops, and 154,565 more have chains that end at a company.
- **Snapshot.** Everything is as of 2026-12-01. The store is not updated.
- **Browsers.** The page was tested in headless Chromium only (`results/browser_spike.txt`): 8.1 s to the first memo with the subset in memory, 3.6 s on a second visit from the browser's stored copy, about 190 ms per memo. Other browsers are untested.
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
