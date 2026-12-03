# LinkMap integrations

Neo4j, MCP, the agent pack and the Relate extension. Back to the [README](../README.md).

## Neo4j: Browser, driver, push and pull

The same `linkmap.rl` opens in Neo4j's own tools. `relate serve` speaks Bolt, so Neo4j Browser and the official drivers connect to it without an export. The same steps, with the MCP setup and the three recorded agent questions, are the "Open in Neo4j or your agent" block on https://trylinkmap.vercel.app/how-it-works#open-in.

**Neo4j Browser.** Serve the store read-only and connect the hosted Browser:

```
relate serve --database ./linkmap.rl --read-only --bolt 7687 --auth neo4j:linkmap
```

Open https://browser.neo4j.io/?connectURL=bolt://neo4j@localhost:7687 and enter the password `linkmap`. In the Queries panel, press Upload and choose `scripts/bolt/linkmap_saved_queries.csv`. It adds a LinkMap folder with 16 saved queries: three graph pictures, three `:param number` setters, and the 10 statements in `queries/`. The CSV is Browser's own export format, written by `scripts/bolt/browser_saved_queries.py`. Steps: `scripts/bolt/browser_guide.md`. The screenshots come from `scripts/bolt/browser_shots.mjs`.

![The OFAC 50% path to Robinbest (02873779) in Neo4j Browser](../assets/readme/neo4j-browser-50-percent-02873779.png)

![Saved query ofac_50 run for 02873779 in Neo4j Browser](../assets/readme/neo4j-browser-saved-queries.png)

![The 25% chain to 32 Dental Care (07387595) in Neo4j Browser](../assets/readme/neo4j-browser-chain-07387595.png)

![The designation of JSC Russian Railways and the owner of 01544410 in Neo4j Browser](../assets/readme/neo4j-browser-designation-01544410.png)

**Driver.** `scripts/bolt/bolt_check.mjs` reads the store with the official `neo4j-driver` 6 over Bolt 5.4 (server agent Relate/1.5.0), counts the nodes and runs the designation query for 01544410 (`results/bolt_check.txt`).

**Push and pull.** `scripts/bolt/neo4j_roundtrip.py` pushes one case, the ownership closure of Robinbest (02873779), into Neo4j Community 2026.10.2 in Docker with `relate push`, pushes it again (0 created, 11 updated), pulls it back into a new store with `relate pull`, and runs the memo on both. Node and relationship counts match (2 Company, 1 Person, 3 Sanctioned, 3 LISTED_AS, 2 OWNS) and the memo verdicts are identical (`results/neo4j_roundtrip.txt`).

Caveats:

- `relate push` in Relate 1.5.0 sends `application/vnd.neo4j.query.v1.2`. Neo4j 5.26 and 2025.12 answer HTTP 415. Neo4j 2026.10 accepts it.
- Neo4j Community cannot store vector properties, so the script drops `name_vec` (read only by `scripts/person_matching.py`, never by a memo statement) from a temporary copy before pushing. `linkmap.rl` is untouched. Aura was not tried, so the push to Aura is untested.
- Chrome's Local Network Access check can block https://browser.neo4j.io from reaching `ws://localhost` until you allow it. The screenshot script turns the check off with Chromium flags.

## MCP worked questions

`relate serve` exposes the store over the Model Context Protocol, read-only, with no writer lease:

```
relate serve --mcp stdio --database ./linkmap.rl --read-only --safe
```

Tools (Relate v1.5.0): `read_cypher` (arguments `statement`, `parameters`, `timeout_seconds`) and `get_schema`. Write and schema statements are rejected.

Client configuration for Kiro, Claude Code and Cursor is in `agent/README.md`, and `agent/mcp.json` is the shared entry. Every entry passes `--read-only --safe`.

`python3 scripts/mcp_demo.py` reproduces the three questions below. It speaks JSON-RPC over stdio to `relate serve`, with no client library, and sends one `tools/call` to `read_cypher` per statement from `queries/`, with `$number` or `$q` as a parameter. `--safe` refuses an unbounded `MATCH ... RETURN`, so the demo appends `LIMIT 200` to each statement (`results/cypher_gate.txt` lists which statements `--safe` accepts as written and which need the `LIMIT`). The full request and response transcript is `results/mcp_questions.txt`.

**1. Does anyone cross 25% in company 00186222 only through a chain of companies, and how?**
Statements: `queries/threshold_25.cypher` and `queries/ownership_chains.cypher`, `number = "00186222"`. Answer: Mrs Francine Mary Meggett Jeffs holds 56.25-100% across 2 chains, verdict confirmed. The chains are Jeffs > LASERARCH PROPERTIES LIMITED > STONEWOOD SECURITIES LIMITED (75-100% x 50-75% = 37.5-75%) and Jeffs > ACEHART LIMITED > STONEWOOD SECURITIES LIMITED (75-100% x 25-50% = 18.75-50%). The target's own register page shows only the two companies.

**2. Company 01573317: is it blocked under OFAC's 50 Percent Rule, and is it owned or controlled under the UK regime?**
Statements: `queries/ofac_50.cypher` and `queries/uk_owned_or_controlled.cypher`, `number = "01573317"`. Answer: KALA PENSION TRUST LIMITED is blocked under OFAC at an aggregate of 75-100% through one chain from KALA LIMITED, which is matched to the SDN list by exact registration number. The UK query returns no row: no single designated person holds more than 50% or controls it. One graph, two answers.

**3. Which company is "selvic shipping", and what does its screening memo say?**
Statements: `queries/search_company.cypher` with `q = "selvic AND shipping"`, then `effective_ownership`, `ofac_50`, `uk_owned_or_controlled` and `psc_flags` for the top hit. Answer: the hit is 01295372, SELVIC SHIPPING SERVICES LIMITED. Mr Alexey Maximchuk owns 56.25-100% through one chain. OFAC returns no row. The UK query says owned and controlled through M9 LOGISTICS LIMITED, which holds voting rights over 50%. That company is matched to the UK list by name, not by registration number, so treat it as a lead.

**Recorded transcript.** `relate serve --mcp stdio --database ./linkmap.rl --read-only --safe` exposes 2 tools, `read_cypher` and `get_schema`. A write attempt returns "Only MATCH queries are allowed for read-query". `results/mcp_transcript.txt` records three analyst questions with the exact tool calls and answers: a 25% threshold through a company chain (00186222), OFAC versus UK on 01573317, and a name search then memo for "selvic shipping". Run: `python3 scripts/mcp_transcript.py`.

## Ask your own coding agent

Relate ships an agent skill. `relate skill install` copies it into every coding agent it detects (`--agent NAME` targets one; `relate skill list` shows the install state). After that, ask your own coding agent about the store in plain language, for example: "Using linkmap.rl, who owns company 00186222 and does anyone cross 25%?" The agent writes Cypher against the store with `--read-only` and `--mode envelope`, binds values as parameters, and can use `queries/` as the reference statements. The same store is available to MCP clients through the configuration above.

`relate skill install [--agent NAME]` copies Relate's embedded skill bundle (SKILL.md plus 18 reference files, 135,910 bytes, version 1.5.0) into each detected agent's skills directory, for example `~/.claude/skills/relate`. `list` and `check` report state and drift, `remove` deletes only marker-owned directories. There is no dry-run flag. Tested with `HOME=/tmp/skillhome`; install, list, check ("up to date") and remove all worked.

## The Relate extension

LinkMap ships a `linkmap` importer for `relate run`. Install it from the release, point `RELATE_LOAD_CSV_DIR` at the folder that holds the extracted sources (`psc_N.tsv`, `company_names.csv`, `sanctions.csv`, `uk_designations.csv` and their id files), and run it into a new store:

```
relate extension install linkmap --github ashutosh887/linkmap@v1.0.0
RELATE_LOAD_CSV_DIR=$PWD/data/work relate run linkmap --database my.rl
relate clone my.rl linkmap.rl
```

`--max-companies N` builds a subset and `--keep-csv` keeps the staged CSVs. The files are in `extension/`; `scripts/build_extension.py` builds the archive. The run took 118 s to stage and wrote a 306.9 MB store that `relate clone` compacts. `scripts/extension_counts.py` compares it with the reference build in `results/extension_counts.txt`.

**What it does not do yet.** The extension runs the graph build only. It lacks the person-matching step (25,931 `ListedName` nodes, `match_strength`, the vector indexes, and dropping name-only edges: LISTED_AS stays 226 and UK_LISTED_AS 107, against 136 and 74 in `linkmap.rl`) and the ceased-owner step (652 `OWNED` edges, 21 extra Company nodes, 257 extra Person nodes, `designated_on`). The person step needs the store path, which an extension is never given; the ceased step reads files the extension does not stage. The verdict in `results/extension_counts.txt` against the final store is MISMATCH, with 8 differing lines. The `--github` install has not been tested from a public release.
