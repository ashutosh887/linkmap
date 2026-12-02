# LinkMap agent pack

This directory lets a coding agent use linkmap.rl without reading the repo first.

- `SKILL.md` is the skill. It gives the schema, the safe way to open the store and ten recipes. Each recipe is a command that was run against linkmap.rl, with the row count it returned.
- `mcp.json` is the MCP server entry shared by the clients below.
- `scripts/agent_pack_check.py` reruns every recipe and writes `results/agent_pack_check.txt`.

## Attach the store over MCP

The server is read-only and exposes two tools, `read_cypher` and `get_schema`. `results/mcp_transcript.txt` records a real session: the tool list, a `get_schema` call, then Cypher the agent wrote for three questions and the rows that came back.

Run from the repo root so `./linkmap.rl` resolves, or put the absolute path of the store in `--database`.

```
relate serve --mcp stdio --database ./linkmap.rl --read-only
```

### Kiro

Save as `.kiro/settings/mcp.json` in the workspace:

```json
{
  "mcpServers": {
    "linkmap": {
      "command": "relate",
      "args": ["serve", "--mcp", "stdio", "--database", "./linkmap.rl", "--read-only"]
    }
  }
}
```

To install the skill, copy `agent/SKILL.md` to `.kiro/skills/linkmap/SKILL.md`.

### Claude Code

```
claude mcp add linkmap -- relate serve --mcp stdio --database ./linkmap.rl --read-only
```

For Claude Desktop, add the same `mcpServers` block as above to `claude_desktop_config.json` and use the absolute path to linkmap.rl. To install the skill, copy `agent/SKILL.md` to `.claude/skills/linkmap/SKILL.md`.

### Cursor

Save as `.cursor/mcp.json` in the workspace, or `~/.cursor/mcp.json` for every project:

```json
{
  "mcpServers": {
    "linkmap": {
      "command": "relate",
      "args": ["serve", "--mcp", "stdio", "--database", "./linkmap.rl", "--read-only"]
    }
  }
}
```

## Check the recipes

```
/tmp/lmvenv/bin/python scripts/agent_pack_check.py
```

The script exits non-zero if any recipe errors or returns a different row count than SKILL.md records.
