# Relate in LinkMap

Every Relate feature LinkMap uses, the file that uses it and the result file that proves it ran. Relate v1.5.0. Each result file starts with the command that wrote it.

| Relate feature | What LinkMap does with it | File | Proof |
|---|---|---|---|
| Single-file `.rl` store, committed to the repo | The whole UK graph (1,011,235 companies) and the GLEIF screening graph ship as two files a judge clones and opens | `linkmap.rl`, `linkmap-global.rl` | `results/store_info.json`, `results/fresh_clone.txt` |
| `relate import` from CSV, typed `neo4j-admin` headers | Builds each store in one streaming pass | `scripts/build_graph.py` (`run_import`), `scripts/build_global.py`, `scripts/import_lv.py` | `results/graph_counts.txt`, `results/global_build.txt`, `results/lv_import_counts.txt` |
| `relate import` with a typed vector column and from Parquet | Loads name vectors at import time instead of through LOAD CSV afterwards: 3.7x faster on a 100,000-company slice, and the store is 18,432,000 bytes against 123,158,528 | `scripts/relate_import_check.py` | `results/relate_import_check.txt` |
| `relate clone` | Compacts a store after a write session, and copies a `.rl` file into a directory store for live follow | `scripts/expand_store.sh`, `scripts/relate_live_check.py` | `results/relate_live_check.txt`, `results/relate_issue_repros.txt` (R4) |
| `relate info` | Reads store metadata without opening it | `scripts/relate_issue_repros.py` | `results/relate_issue_repros.txt` (R4) |
| CLI read-only opens, `--mode envelope`, `--param`, exit codes | Every memo statement and every agent recipe | `scripts/memo.py`, `agent/SKILL.md` | `results/agent_pack_check.txt` |
| `LOAD CSV` with `--load-csv-dir` | Loads person and company name vectors in 15,000-row files | `scripts/person_matching.py`, `scripts/hybrid_search_build.py` | `results/person_matching.txt`, `results/hybrid_search_build.txt` |
| Range indexes, plus the id indexes `relate import` creates | Keyed lookups by company number, person key, LEI | `scripts/build_graph.py` (`INDEX_STATEMENTS`) | `results/explain_gate.txt` (every keyed statement plans with no missing-index notice) |
| Full-text index (`standard-folding`) and `SEARCH ... FULLTEXT INDEX` | Company name search in the CLI | `scripts/create_indexes.cypher`, `queries/search_company.cypher`, `queries/search_company_hybrid.cypher` | `results/search_timing.txt`, `results/hybrid_search_eval.txt` |
| Vector index with a `WITH [...]` filter and `SEARCH ... VECTOR INDEX ... WHERE` | Person-to-list matching on a name vector, filtered by birth month | `scripts/person_matching.py` | `results/person_matching.txt` |
| Hybrid search: `SEARCH ... COMBINE (...) USING WRRF` (preview `hybrid-search`) and the stable `CALL { ... UNION ALL ... }` fusion | Company name search fusing full-text and a trigram vector | `scripts/hybrid_search_build.py`, `scripts/hybrid_search_eval.py`, `scripts/hybrid_search_wrrf_check.py` | `results/hybrid_search_build.txt`, `results/hybrid_search_eval.txt` (WRRF 99.0% top-1, 100% top-5 over 200 queries), `results/hybrid_search_wrrf_check.txt` |
| Variable-length patterns (`*1..5`, `*0..12`), list comprehensions, `reduce` | The OFAC 50 percent rule, UK and EU ownership tests, GLEIF parent chains | `queries/ofac_50.cypher`, `queries/uk_owned_or_controlled.cypher`, `queries/global_screen.cypher` | `results/ofac50_counts.txt`, `results/ofac_faq401_check.txt`, `results/independent_walk.txt` |
| Temporal values (`date`, `duration`) | Owners as of a date, transfers after a designation | `queries/owners_as_of.cypher`, `queries/post_designation_transfers.cypher` | `results/explain_gate.txt` |
| `EXPLAIN`, plan operators and planner notifications | A gate that plans every statement in `queries/` and fails on a write, an unknown label or relationship type, or a missing search index | `scripts/explain_gate.py`, `scripts/cypher_gate.py` | `results/explain_gate.txt`, `results/relate_explain_fixture.txt`, `results/cypher_gate.txt` |
| `--safe` | Reported per statement by the gates; the MCP server runs with it | `scripts/explain_gate.py`, `README.md` (MCP line) | `results/explain_gate.txt`, `results/mcp_transcript.txt` |
| Schema procedures `db.schema.nodeTypeProperties`, `relTypeProperties`, `visualization`, `SHOW INDEXES`, `SHOW PROCEDURES` | Writes a tiny store per committed store with the same labels, types, properties and indexes, so CI can plan every statement without the 94 MB file | `scripts/relate_fixture.py`, `scripts/relate_fixture.sh` | `results/relate_explain_fixture.txt` (same verdict on every statement as the real stores) |
| Use relate in CI (official install script, `DO_NOT_TRACK`, read-only store) | The EXPLAIN gate on fixtures, then on the committed stores | `.github/workflows/ci.yml` | `results/relate_explain_fixture.txt`; the GitHub run itself |
| `relate serve --mcp stdio --read-only` | An agent asks questions of the store | `agent/mcp.json` | `results/mcp_transcript.txt`, `results/mcp_questions.txt` |
| `relate serve --http`: HTTP Query API v2 | A memo statement over HTTP, typed values, a READ transaction, write and auth refusals | `scripts/relate_http_check.py`, `scripts/explain_gate.py` | `results/relate_http_check.txt` |
| `relate serve --bolt` with `neo4j-driver` and Neo4j Browser | The same store in Neo4j tools | `scripts/bolt/bolt_check.mjs` | `results/bolt_check.txt` |
| `--read-only=live` on a directory store | A reader re-screens an entity while a writer adds and removes a list row, the basis of a list-change watch | `scripts/relate_live_check.py` | `results/relate_live_check.txt` |
| Python client `relate-db`: transactions and rollback | The designation what-if, rolled back every time | `scripts/what_if.py` | `results/what_if_check.txt` |
| Python client behind an MCP server of eight fixed tools | Agent tools that return the Cypher file and the source rows with each answer | `agent/server/server.py` | `results/agent_ab_mcp_check.txt` |
| WASM build `@relate/relate-wasm` in a module worker | The memo, console, what-if and portfolio in the browser, from shards | `web/src/engine/engine.worker.js` | `results/web_api_parity.txt`, `results/web_api_parity_local.txt` |
| `relate push` and `relate pull` | Round trip of a closure through Neo4j Community | `scripts/bolt/neo4j_roundtrip.py` | `results/neo4j_roundtrip.txt` |
| Extensions: `relate extension`, `relate run` | The `linkmap` importer as an installable extension | `extension/`, `scripts/build_extension.py` | `results/extension_counts.txt` |
| Agent skill (`relate skill`) | Recipes an agent runs as written | `agent/SKILL.md` | `results/agent_pack_check.txt` |

## Limits LinkMap works around

Drafts for upstream issues are in `planning/RELATE-ISSUES.md` (not in git). Reproductions: `python3 scripts/relate_issue_repros.py`, output `results/relate_issue_repros.txt`.

- The WASM build has no transactions and no statement timeout. The browser what-if writes, screens, then runs a discard statement and checks that counts and the verdict match the start (`web/src/engine/engine.worker.js`). The console stops a long statement by restarting the worker and reloading the company.
- `LOAD CSV` reads at most 8 MiB per file, so vector loads go in 15,000-row files. A typed vector column in `relate import` has no such cap (`results/relate_import_check.txt`).
- A `.rl` store written in place is much larger than a clone of the same graph, so every build ends with `relate clone`.
- The whole graph lives in memory: a read-only open of `linkmap.rl` (94 MB) peaks near 2 GB resident (`results/relate_issue_repros.txt`, R8).
