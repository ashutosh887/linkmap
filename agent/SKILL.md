---
name: linkmap
description: Query the LinkMap graph store (linkmap.rl) with the Relate CLI or MCP. Use it to find who owns a UK company through chains of companies, whether OFAC's 50 percent rule or the UK owned-or-controlled test reaches it, ownership loops, divestments after a designation, and sanctions-list person matches.
---

# LinkMap store

linkmap.rl is a single-file Relate database built from the Companies House PSC snapshot of 2026-12-01 and the OFAC SDN and UK sanctions lists. Open it from the repo root.

## Open it safely

Always pass `--read-only` and `--mode envelope`. Envelope output is JSON with `columns`, `rows`, `truncated` and `error`. Pass every value with `--param name=<json>`, never inside the statement. Strings need JSON quotes, so write `--param number='"00186222"'`. Company numbers keep their leading zeros.

```
relate --database ./linkmap.rl --read-only --mode envelope --param number='"00186222"' "MATCH (c:Company {number: $number}) RETURN c.name AS name"
```

Exit codes: 0 success (an empty result is also 0), 1 runtime failure, 2 usage error, 5 locked store, 6 rejected statement (syntax, or a write against the read-only store), 7 timeout. Run `relate agent-context` for the full flag list.

## Safe mode

The MCP server runs with `--read-only --safe`. `--safe` refuses a `MATCH` read with no `LIMIT` and no reducing aggregate, and a new named node without a label. The recipes below are bounded by a company number, so through MCP append `LIMIT 200` to them. Without it the server answers `SafeModeViolation` (exit code 6 on the CLI). `--read-only` alone is what blocks writes. `results/cypher_gate.txt` lists which statements `--safe` accepts.

## Row-limit habits

- Add `LIMIT` to any exploratory statement. The recipes below are bounded by one company or by a stated limit.
- Check `truncated` in the envelope. If it is true, narrow the statement. Do not raise the cap first.
- Whole-graph statements (recipe 7) take about two seconds. Do not run unbounded variable-length paths from every node.
- Use `--timeout <ms>` on anything that walks the whole graph.

## Schema

Checked against linkmap.rl with `MATCH (n) RETURN labels(n)[0], count(*)` and `MATCH ()-[r]->() RETURN type(r), count(*)`.

Nodes
- `Company` (1,011,235): `number`, `name`, `status`, `external`, `id`. `external` is true for owners outside the UK register.
- `Person` (328,129): `key`, `name`, `birth_year`, `birth_month`, `id`.
- `Sanctioned` (17,717): OFAC SDN entries with `name`, `sdn_id`, `programs`, `type`, `dob_ranges`.
- `UKDesignated` (5,764): UK list entries with `name`, `uk_id`, `regime`, `designated_on`, `designation_source`, `sanctions_imposed`.
- `ListedName` (25,931): list names with a vector, used by person matching.
- `Flag` (28): PSC register statements with `type`, `category`, `description`.

Relationships
- `OWNS` (1,028,575), from Company or Person to Company: `shares_lo`, `shares_hi`, `voting_lo`, `voting_hi`, `appoints`, `influence`, `notified_on`.
- `OWNED` (652), same endpoints: a ceased stake. It has the same properties plus `ceased_on`.
- `CONTROLS` (175,439), from Company or Person to Company: `appoints`, `influence`, `voting_lo`, `voting_hi`, `notified_on`.
- `HAS_FLAG` (23,617), Company to Flag: `since`, `until`.
- `LISTED_AS` (136), Company or Person to Sanctioned, and `UK_LISTED_AS` (74), to UKDesignated. Both carry `exact_id`, `candidates`, `alias_only`, `match_strength`, `confidence`, `method`, `normalised_name`.

Stakes are bands, so every share figure is an interval. `shares_lo` and `shares_hi` are percentages. A chain multiplies the lows and the highs separately. That is for the 25% ownership test. For sanctions, run `queries/ofac_50.cypher`, `queries/uk_owned_or_controlled.cypher` and `queries/eu_owned_or_controlled.cypher` as written: a blocked company's own stakes count in full (OFAC FAQ 401), so do not multiply along the chain. Treat `exact_id` or a single non-alias candidate with two or more name tokens as a strong listing, and `match_strength = 'dob_match'` as a person confirmed by birth month and year. Name-only matches are leads.

## Recipes

Each recipe is a command run against linkmap.rl. `Rows` is the count it returned. `scripts/agent_pack_check.py` reruns all of them and checks the counts.

### 1. Find a company by name
```bash
relate --database ./linkmap.rl --read-only --mode envelope --param q='"selvic AND shipping"' "$(cat queries/search_company.cypher)"
```
Rows: 1

### 2. Who owns company X, with the chain
```bash
relate --database ./linkmap.rl --read-only --mode envelope --param number='"00186222"' "$(cat queries/ownership_chains.cypher)"
```
Rows: 2

### 3. Who crosses 25 percent, summed over chains
```bash
relate --database ./linkmap.rl --read-only --mode envelope --param number='"00186222"' "$(cat queries/threshold_25.cypher)"
```
Rows: 1

### 4. Is company X blocked at 50 percent (OFAC)
```bash
relate --database ./linkmap.rl --read-only --mode envelope --param number='"01573317"' "$(cat queries/ofac_50.cypher)"
```
Rows: 1

### 5. Is company X owned or controlled under the UK test
```bash
relate --database ./linkmap.rl --read-only --mode envelope --param number='"01573317"' "$(cat queries/uk_owned_or_controlled.cypher)"
```
Rows: 0

### 6. One designation away
```bash
relate --database ./linkmap.rl --read-only --mode envelope --param number='"00186222"' "$(cat queries/one_designation_away.cypher)"
```
Rows: 2

### 7. Ownership loops
```bash
relate --database ./linkmap.rl --read-only --mode envelope --timeout 600000 "$(cat queries/ownership_rings.cypher)"
```
Rows: 389

### 8. INCOMPLETE branches
```bash
relate --database ./linkmap.rl --read-only --mode envelope --param number='"01544410"' "$(cat queries/incomplete_branches.cypher)"
```
Rows: 1

### 9. Divestments to review
```bash
relate --database ./linkmap.rl --read-only --mode envelope --timeout 600000 --param window=30 "$(cat queries/post_designation_transfers.cypher)"
```
Rows: 1

### 10. Person matches confirmed by birth month and year
```bash
relate --database ./linkmap.rl --read-only --mode envelope "MATCH (p:Person)-[l:LISTED_AS|UK_LISTED_AS]->(s) WHERE l.match_strength = 'dob_match' RETURN p.name AS person, type(l) AS list, s.name AS listed_name ORDER BY list, person LIMIT 50"
```
Rows: 24

## Reading results

- A recipe returning no rows is a valid answer (exit 0). Recipe 5 returns none for 01573317 because the UK test finds no designated person over 50 percent or controlling it, while recipe 4 shows OFAC blocks it.
- Recipe 8 reports each branch that ends at a company with no recorded owner. That branch is INCOMPLETE, so the screening result for the company is not final.
- Recipe 9 lists leads for an analyst. Many divestments are legitimate.
- Say which match strength a person finding rests on. Do not call a name-only match an identity.
