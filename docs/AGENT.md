# LinkMap agent: fixed tools over linkmap.rl, and an A/B with and without the graph

LinkMap ships two ways for an agent to read the store:

1. `relate serve --mcp stdio --database ./linkmap.rl --read-only --safe` (see `agent/README.md`). The agent writes its own Cypher.
2. `agent/server/server.py`, described here. The agent gets eight fixed tools. Each tool runs Cypher files from this repo with parameters, and no tool accepts Cypher from the model. Every result names the Cypher file, the parameters and the source record ids, so an answer can be traced to register rows and list entries and rerun by hand.

The second server is the one the A/B in this document measures.

## Install

Python 3.10 or newer (the `mcp` package needs it).

```
python3 -m venv .venv-agent
.venv-agent/bin/pip install -r agent/server/requirements.txt
.venv-agent/bin/python agent/server/server.py --toolset graph
```

The last line starts the server on stdio and waits for a client. It loads `linkmap.rl` (about 2.4 GB of memory, 4 seconds). It copies the store into a private scratch folder first and never opens `linkmap.rl` for writing; the scratch copy is deleted when the server exits.

## Plug it into a client

Use absolute paths. The client starts the server itself; nothing has to run beforehand.

### Claude Desktop

Add to `claude_desktop_config.json` (Settings, Developer, Edit Config), then restart Claude Desktop:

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

### Claude Code

```
claude mcp add linkmap-tools -- /ABSOLUTE/PATH/linkmap/.venv-agent/bin/python /ABSOLUTE/PATH/linkmap/agent/server/server.py --toolset graph
```

### Cursor, Kiro and other MCP clients

The same `mcpServers` block as for Claude Desktop goes in `.cursor/mcp.json` or `.kiro/settings/mcp.json`. Any client that speaks MCP over stdio works. The client brings its own model and key; the server calls no model.

Then ask, for example: "Under the OFAC 50 Percent Rule, is Aricom Treasury Uk Limited (06296371) blocked? Show the chain and cite the register rows."

## The tools

| Tool | What it answers | Cypher it runs |
|---|---|---|
| `search_company` | A company by number or by name | `agent/server/cypher/company_by_number.cypher`, `queries/search_company.cypher` |
| `ownership_chain` | Chains up to the ultimate owners, effective stake bands, control without shares | `queries/ownership_chains.cypher`, `queries/effective_ownership.cypher`, `queries/control_paths.cypher` |
| `sanctions_rulings` | OFAC 50 Percent Rule, UK OFSI 4.1 and EU verdicts, aggregate bands, blockers with chains, the counted witness | `queries/ofac_50.cypher`, `queries/uk_owned_or_controlled.cypher`, `queries/eu_owned_or_controlled.cypher`, `queries/witness.cypher` |
| `why_blocked` | Every path from a listed party down to the company, with a register row id per hop and the list entry id at the top | the regime query, `agent/server/cypher/listed_paths.cypher` |
| `what_if_designate` | Which companies become blocked under the OFAC rule if one more company or person were listed | `queries/ofac_50_all.cypher` with the statements in `scripts/what_if.py`, inside a transaction that is always rolled back |
| `loops` | Circular ownership through the company: loops of 2 and 3 companies, and of 4 to 14 | `web/queries/ownership_loops.cypher`, `queries/ownership_loops_long.cypher` |
| `declared_parents` | Direct and ultimate parents GLEIF declares for the company's LEI | `queries/declared_parents.cypher` |
| `chain_gaps` | Where each chain stops (foreign owner, past 6 hops) and the company's register flags | `queries/incomplete_branches.cypher`, `queries/psc_flags.cypher` |

The query files under `queries/` are the same files the memo, the site and the CLI run; the server does not change their logic. The verdict labels come from the memo's own views in `scripts/sanctions_verdicts.py`. The four small files under `agent/server/cypher/` only look up a company, its direct owners, the register fields of an edge, and the listed-party paths used for citations.

Every result has the same envelope:

```json
{"tool": "why_blocked", "source": "linkmap.rl", "cypher_file": ["queries/ofac_50.cypher", "..."],
 "params": {"number": "17337405", "regime": "ofac"},
 "source_record_ids": ["ofac:50817", "psc:17337405<-11156466@2026-07-13"], "result": {"...": "..."}}
```

Source record ids:

- `psc:<owned><-<owner>@<notified_on>`: one row of the Companies House PSC register. The owner is a company number, or for a person the register key (normalised name, birth year and month).
- `ofac:<SDN entry id>`, `uk:<UK sanctions list id>`, `eu:<EU list id>`: the list entry that makes a party listed.
- `gleif:<LEI>` and `gleif_rr:<child LEI>-><parent LEI>:<direct|ultimate>`: GLEIF Level 1 and Level 2 records.
- `companies_house:<number>`: a company record.

To rerun any result by hand:

```
relate --database ./linkmap.rl --read-only --param number='"17337405"' "$(cat queries/ofac_50.cypher)"
```

## The A/B: one model, with and without the graph

`scripts/agent_ab_run.py` runs one model through 60 frozen investigation questions twice, with the same system prompt; only the tool list differs.

- **graph arm:** `server.py --toolset graph`, the eight tools above.
- **flat arm:** `server.py --toolset flat`, two tools with the same envelope: `sanctions_list_search` (name or registration-number search over the OFAC SDN, UK and EU lists, the list lookup baseline behind the "3 of 28" figure) and `psc_direct_owners` (the raw register rows filed for one company number, so direct owners only). A model in this arm can still walk a chain one lookup at a time.

### The question set

`evals/agent_ab/questions.jsonl`, sha256 in `evals/agent_ab/questions.sha256`. The runner refuses to run if the file no longer matches its hash. 60 questions, 18 of them negatives:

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

The answer key never comes from the graph tools. `scripts/agent_ab_build_set.py` reads the raw Companies House PSC snapshot (33 zips) in plain Python and applies `scripts/ownership_rules.py`, the independent rule code that agrees with the store on every verdict (`results/rule_store_check.txt`, `results/independent_walk.txt`, 364 of 364). Before it writes the key it checks that code against the 18 rule fixtures in `tests/ofac_faq401_fixture` (OFAC FAQ 398, 399 and 401, OFSI 4.1, EU 11623/24); 18 of 18 agree. Loops come from strongly connected components of the raw share edges, parents from the raw GLEIF golden copy files. The store supplies one input only: which parties are listed (the listing join), frozen in `evals/agent_ab/seeds.json`; both arms share that join. The questions keep to the companies in the store, as `scripts/independent_walk.py` does. The negatives include parents of blocked companies, companies blocked under OFAC that are not owned or controlled under the UK or EU test, a designated party's stake below the UK threshold, and companies whose designation would block nothing. `results/agent_ab_build_set.txt` lists every question with its key.

### Dry run: the whole pipeline with no model

```
.venv-agent/bin/python scripts/agent_ab_run.py --dry-run
```

This replaces the model with a scripted oracle and runs everything else for real: both MCP servers over stdio, every tool call, the transcripts and the scoring. Output: `results/agent_ab_dryrun.txt`, transcripts in `results/agent_ab/dryrun/<arm>/<id>.jsonl`.

Result on the frozen set (`results/agent_ab_dryrun.txt`):

| Arm | Correct | Positives | Negatives | Sanctions cases one hop from a listed party | Two or more hops | Tool calls |
|---|---|---|---|---|---|---|
| graph oracle | 60 of 60 | 42 of 42 | 18 of 18 | 21 of 21 | 6 of 6 | 60 |
| flat scripted policy | 39 of 60 | 21 of 42 | 18 of 18 | 18 of 21 | 0 of 6 | 110 |

Read these two rows for what they are. The graph oracle calls the one right tool and copies the answer from the result, so 60 of 60 says the eight tools agree with the independent key on every question; it is not a model score. The flat row is a fixed list-lookup policy (direct owners, then each owner's name on the list), not a model. A model in the flat arm can do better than that policy by walking chains, and a model in the graph arm can do worse than the oracle by misreading results. Only a run with a real model measures that, and none has been made yet.

### Cost estimate before a paid run

```
.venv-agent/bin/python scripts/agent_ab_run.py --estimate --price-in <USD per million input tokens> --price-out <USD per million output tokens>
```

This reads the dry-run transcripts and prints the model calls and tokens a real run should take, an expected figure and a ceiling (`results/agent_ab_estimate.txt`). It calls nothing.

### Real run with your own key

The runner talks to any OpenAI-compatible chat completions endpoint with tool calls. Set three variables:

```
export LINKMAP_AB_BASE_URL=...
export LINKMAP_AB_MODEL=...
export LINKMAP_AB_API_KEY=...
.venv-agent/bin/python scripts/agent_ab_run.py --limit 3
.venv-agent/bin/python scripts/agent_ab_run.py
```

- Amazon Bedrock: `LINKMAP_AB_BASE_URL=https://bedrock-mantle.<region>.api.aws/v1`, a Bedrock API key as `LINKMAP_AB_API_KEY` (or `AWS_BEARER_TOKEN_BEDROCK`), and a model id the endpoint lists at `GET /v1/models`.
- Anthropic: `LINKMAP_AB_BASE_URL=https://api.anthropic.com/v1`, an Anthropic key, a current Claude model id.
- OpenAI: `LINKMAP_AB_BASE_URL=https://api.openai.com/v1`, an OpenAI key, a model id. Models that refuse `max_tokens` take `LINKMAP_AB_MAX_TOKENS_FIELD=max_completion_tokens`; models that refuse a temperature take `LINKMAP_AB_TEMPERATURE=` (empty).

Flags: `--arm graph|flat|both`, `--limit N` (first N questions), `--max-turns` (tool turns per question, default 10; on the last turn the model is told to answer), `--max-tokens`. A run writes `results/agent_ab_summary.txt` (or `results/agent_ab_summary_<model>_first<N>.txt` with `--limit`): accuracy per arm, per question type, for one-hop and multi-hop sanctions cases, model calls, tool calls and the tokens the endpoint reported. Each question's full transcript (every message, tool call, tool result and usage) is in `results/agent_ab/<model>/<arm>/<id>.jsonl`.

The flat arm needs the processed lists and register rows under `data/work/` (`scripts/fetch_psc.sh`, `scripts/build_sanctions.py`, `scripts/build_uk_sanctions.py`, `scripts/build_eu_un_sanctions.py`), which are not in git. The graph arm needs only `linkmap.rl`. Rebuilding the question set needs the raw PSC snapshot zips and the GLEIF golden copy as well; judges do not need to, since the set is frozen.

### Check the server with a real MCP client

```
.venv-agent/bin/python scripts/agent_ab_mcp_check.py
```

It starts both servers through the official `mcp` Python client, completes the handshake, lists the tools and calls every tool once, checking each result for `cypher_file`, `params` and `source_record_ids`. Output: `results/agent_ab_mcp_check.txt`.

## Limits

- Screening leads, not legal advice. Verdicts rest on the register's share bands; "possibly" means the bands straddle the threshold.
- The listing join (which register party is a listed party) is the same in both arms and in the key. A wrong name match there would be wrong everywhere; `results/sanctions_weak_matches.txt` lists the matches LinkMap does not use.
- `what_if_designate` covers the OFAC rule only.
- `ownership_chain` follows 1 to 4 share hops, as the memo does; the sanctions queries go to 6, and the key has no hop limit. Every question in the set sits within those limits.
