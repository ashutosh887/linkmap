# LinkMap agent pack

This directory lets a coding agent use linkmap.rl without reading the repo first.

- `SKILL.md` is the skill. It gives the schema, the safe way to open the store and ten recipes. Each recipe is a command that was run against linkmap.rl, with the row count it returned.
- `mcp.json` is the MCP server entry shared by the clients below.
- `scripts/agent_pack_check.py` reruns every recipe and writes `results/agent_pack_check.txt`.
- `scripts/cypher_gate.py` plans every `queries/*.cypher` file and every recipe with `EXPLAIN` and writes `results/cypher_gate.txt`.

## Attach the store over MCP

The server is read-only, runs in safe mode, and exposes two tools, `read_cypher` and `get_schema`. `results/mcp_transcript.txt` records a real session: the tool list, a `get_schema` call, then Cypher the agent wrote for three questions and the rows that came back.

Run from the repo root so `./linkmap.rl` resolves, or put the absolute path of the store in `--database`.

```
relate serve --mcp stdio --database ./linkmap.rl --read-only --safe
```

### Kiro

Save as `.kiro/settings/mcp.json` in the workspace:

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

To install the skill, copy `agent/SKILL.md` to `.kiro/skills/linkmap/SKILL.md`.

### Claude Code

```
claude mcp add linkmap -- relate serve --mcp stdio --database ./linkmap.rl --read-only --safe
```

For Claude Desktop, add the same `mcpServers` block as above to `claude_desktop_config.json` and use the absolute path to linkmap.rl. To install the skill, copy `agent/SKILL.md` to `.claude/skills/linkmap/SKILL.md`.

### Cursor

Save as `.cursor/mcp.json` in the workspace, or `~/.cursor/mcp.json` for every project:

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

## Check the recipes

```
/tmp/lmvenv/bin/python scripts/agent_pack_check.py
```

The script exits non-zero if any recipe errors or returns a different row count than SKILL.md records.

## Safe mode

`--read-only` is the fence: no statement can change the store. `--safe` is a second policy on the statement shape, checked before anything runs. In relate 1.5.0 it refuses three things:

- `CREATE` or `MERGE` of a new named node without a label.
- A `MATCH` read whose final `RETURN` or `WITH` has no `LIMIT` and no reducing aggregate such as `count(*)`. `collect()` does not count.
- A remote `--load` source.

It judges shape, not effect, so a labelled `MATCH ... DELETE` passes it. Only `--read-only` stops that. The MCP entry in `mcp.json` uses both flags. The recipes in `queries/` are bounded by a company number, not by `LIMIT`, so under `--safe` an agent appends `LIMIT 200` to them. `results/cypher_gate.txt` records, for every statement, whether `--safe` accepts it as written, accepts it with `LIMIT` appended, or refuses it. Only recipe 7 and `queries/ownership_rings.cypher` are refused even with `LIMIT`. They are whole-graph statements for the CLI without `--safe`.

A write and an unbounded read against the MCP server, run through a real session:

```
CREATE (:Probe {x: 1})              -> isError: "Only MATCH queries are allowed for read-query"
MATCH (c:Company) RETURN c.name     -> Error: syntax error: SafeModeViolation: This statement is not allowed in safe mode: an unbounded read (`MATCH … RETURN` or `MATCH … WITH` without `LIMIT`). ...
MATCH (c:Company {number: '02873779'}) RETURN c.name AS name LIMIT 1 -> {"columns":["name"],"rows":[{"name":"ROBINBEST LIMITED"}], ...}
```

The same on the CLI, with exit code 6 for each refusal:

```
$ relate --database ./linkmap.rl --read-only --safe --mode envelope 'MATCH (p:Company) DETACH DELETE p'
semantic error: WriteOnReadOnlyAccessDatabase: No write operations are allowed on this database. The database is in read-only mode on this Neo4j instance.
$ relate --database ./linkmap.rl --read-only --safe --mode envelope 'MATCH (p:Company) RETURN p.name AS n'
syntax error: SafeModeViolation: This statement is not allowed in safe mode: an unbounded read (`MATCH … RETURN` or `MATCH … WITH` without `LIMIT`). ...
$ relate --database ./linkmap.rl --read-only --safe --mode envelope 'CREATE (n {a:1})'
syntax error: SafeModeViolation: This statement is not allowed in safe mode: CREATE or MERGE of a new node `n` without a label. ...
$ relate --database ./linkmap.rl --read-only --safe --mode envelope 'MATCH (p:Company) RETURN count(p) AS n'
{"columns":["n"],"columnTypes":["INTEGER"],"rows":[{"n":1011235}],"truncated":false,...}
```

## Gate the statements

```
/tmp/lmvenv/bin/python scripts/cypher_gate.py
```

The script starts two read-only `relate serve --http` processes on free ports, one with `--safe`, and sends every statement with `EXPLAIN` in front, so nothing executes. A statement fails if it does not parse, if its plan holds a write operator (`Create`, `Merge`, `Delete`, `DetachDelete`, `SetProperty`, `RemoveProperty`, `Foreach`, `CreateIndex` and the like) or its text holds a write keyword outside a string, or if a recipe is unbounded: no `LIMIT`, no company number in a node pattern and no `--timeout`. A recipe must also pass `--read-only` and `--mode envelope`, and its recorded row count may not exceed its own `LIMIT`. Three negative controls (a `SET`, a syntax error, an unbounded read) must be rejected. The output is `results/cypher_gate.txt`, and `scripts/verify_all.sh` and the CI `store-smoke` job require `N of N passed`.

## Query over HTTP

`relate serve --http` hosts the Neo4j Query API v2 on the same store. Basic authentication is on by default. `--auth user:password` sets the credential, and without it relate writes a token file next to the store.

```
relate serve --database ./linkmap.rl --http 7480 --read-only --safe --auth linkmap:demo
```

A bounded read with a parameter:

```
$ curl -s -u linkmap:demo -H 'Content-Type: application/json' \
    -d '{"statement":"MATCH (c:Company {number: $number}) RETURN c.number AS number, c.name AS name LIMIT 1","parameters":{"number":"02873779"}}' \
    http://127.0.0.1:7480/db/neo4j/query/v2
{"data":{"fields":["number","name"],"values":[["02873779","ROBINBEST LIMITED"]]},"bookmarks":[],"timings":{...},"planCache":"miss"}
HTTP 200
```

An unbounded read, a write and a request without a credential:

```
{"statement":"MATCH (c:Company) RETURN c.name AS name"}
{"errors":[{"code":"42N06","message":"syntax error: SafeModeViolation: This statement is not allowed in safe mode: an unbounded read ..."}]}
HTTP 400

{"statement":"MATCH (c:Company {number: $number}) SET c.name = \"x\"","parameters":{"number":"02873779"}}
{"errors":[{"code":"42N18","message":"semantic error: WriteOnReadOnlyAccessDatabase: No write operations are allowed on this database. The database is in read-only mode on this Neo4j instance."}]}
HTTP 400

no credential
{"errors":[{"code":"42NFF","message":"authentication required"}]}
HTTP 401
```

A shipped recipe over HTTP, with `LIMIT` appended for safe mode, returns the OFAC verdict for 01573317 as JSON (`KALA PENSION TRUST LIMITED`, 75 to 100 percent, directly listed through `KALA LIMITED`) with HTTP 200. Send the recipe as a JSON string with `jq -Rs '{statement: ., parameters: {number: "01573317"}}'`. The server holds the store for as long as it runs, so stop it before opening the store for writing.

## What relate 1.5.0 does not offer here

- `--read-only=live` is refused for a `.rl` file: `semantic error: live freshness (WAL follow) is only supported for native directory databases`. It needs the store in directory form.
- `relate import` builds a new store from CSV or Parquet. LinkMap already has its store, so the pack does not use it.
- Hybrid search (full-text plus vector, fused by reciprocal rank) is a Cypher pattern. The pack does not use it.

