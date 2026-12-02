import json
import statistics
import sys
from collections import defaultdict
from pathlib import Path

import relate

ROOT = Path(__file__).resolve().parent.parent
DATABASE = ROOT / "linkmap.rl"
OUT = ROOT / "results" / "incomplete_counts.txt"
CHAIN_DEPTH = 4
SCREEN_DEPTH = 6
SHARD_COMPANIES = 5000
STATEMENTS = json.loads((ROOT / "web" / "src" / "data" / "register_statements.json").read_text())
NO_OWNER = set(STATEMENTS["noOwnerOrExempt"])
OWNER_UNKNOWN = set(STATEMENTS["ownerUnknown"])

COMPANIES = "MATCH (c:Company) RETURN id(c) AS id, c.number AS number, coalesce(c.external, false) AS external"
OWNS = "MATCH (a)-[:OWNS]->(b:Company) RETURN id(a) AS src, id(b) AS dst"
FLAGS = "MATCH (c:Company)-[:HAS_FLAG]->(f:Flag) RETURN id(c) AS id, f.type AS type"
CONTROLLED = "MATCH (a)-[:CONTROLS]->(c:Company) RETURN DISTINCT id(c) AS id"


def classify(database=DATABASE):
    connection = relate.connect(str(database), read_only=True)
    companies = {row["id"]: (row["number"], row["external"]) for row in connection.execute(COMPANIES)}
    parents = defaultdict(list)
    for row in connection.execute(OWNS):
        parents[row["dst"]].append(row["src"])
    flag_types = defaultdict(set)
    for row in connection.execute(FLAGS):
        flag_types[row["id"]].add(row["type"])
    controlled = {row["id"] for row in connection.execute(CONTROLLED)}
    connection.close()
    terminal = {node for node in companies if node not in parents}
    external = {node for node in terminal if companies[node][1]}

    def upstream(targets, depth):
        near = {node: any(parent in targets for parent in parents.get(node, ())) for node in companies}
        for _ in range(depth - 1):
            near = {node: near[node] or any(near.get(parent, False) for parent in parents.get(node, ())) for node in companies}
        return near

    def exact_walk(depth):
        reach = {node: node in parents for node in companies}
        for _ in range(depth):
            reach = {node: any(reach.get(parent, False) for parent in parents.get(node, ())) for node in companies}
        return reach

    def simple_path_to_owned(node, remaining, path):
        if remaining == 0:
            return node in parents
        return any(parent in companies and parent not in path and simple_path_to_owned(parent, remaining - 1, path | {parent})
                   for parent in parents.get(node, ()))

    candidates = [node for node, hit in exact_walk(SCREEN_DEPTH).items() if hit]
    beyond = {node for node in candidates if simple_path_to_owned(node, SCREEN_DEPTH, frozenset({node}))}
    terminal_screen = upstream(terminal, SCREEN_DEPTH)
    people = {parent for owned in parents.values() for parent in owned if parent not in companies}
    has_owners = upstream(terminal | people, CHAIN_DEPTH)
    branch = {node: terminal_screen[node] or node in beyond for node in companies}
    gap = {}
    for node in companies:
        kinds = flag_types.get(node, set())
        if kinds & OWNER_UNKNOWN:
            gap[node] = "owner_unknown_statement"
        elif not has_owners[node] and not branch[node] and not kinds & NO_OWNER:
            gap[node] = "control_only" if node in controlled else "no_record"
    return {
        "companies": companies,
        "parents": parents,
        "terminal": terminal,
        "external": external,
        "branch": branch,
        "beyond": beyond,
        "branch_chain_depth": upstream(terminal, CHAIN_DEPTH),
        "external_branch": upstream(external, SCREEN_DEPTH),
        "gap": gap,
        "flag_types": flag_types,
        "controlled": controlled,
    }


def main():
    found = classify()
    companies, parents, terminal, external = found["companies"], found["parents"], found["terminal"], found["external"]
    branch, gap = found["branch"], found["gap"]
    affected = {node for node in companies if branch[node]} | set(gap)
    order = sorted(companies, key=lambda node: companies[node][0])
    shard_shares = []
    for start in range(0, len(order), SHARD_COMPANIES):
        chunk = order[start:start + SHARD_COMPANIES]
        shard_shares.append(sum(1 for node in chunk if node in affected) / len(chunk))
    total = len(companies)
    branch_total = sum(1 for node in companies if branch[node])
    extended_only = sum(1 for node in companies if branch[node] and not found["branch_chain_depth"][node])
    beyond_only = sum(1 for node in companies if node in found["beyond"] and not found["branch_chain_depth"][node])
    owning = {parent for owned in parents.values() for parent in owned if parent in companies}
    terminal_owners = owning & terminal
    by_kind = defaultdict(int)
    for kind in gap.values():
        by_kind[kind] += 1
    lines = [
        "INCOMPLETE definition (queries/incomplete_branches.cypher plus the root rule in scripts/memo.py and web/src/engine/incomplete.ts):",
        f"  branch: a Company owner reached by a simple OWNS chain of at most {SCREEN_DEPTH} hops that either has no incoming OWNS edge, or sits at exactly {SCREEN_DEPTH} hops and has incoming OWNS edges (the chain continues past the screening limit)",
        f"  the ownership chains in the memo stop at {CHAIN_DEPTH} hops; the INCOMPLETE walk goes to {SCREEN_DEPTH}, the same depth as the page's closure shards",
        "  root gap: the register states its owner is unknown or unconfirmed (web/src/data/register_statements.json ownerUnknown), or the company has no terminal owner within the chain depth, no branch and no no-owner or exemption statement",
        f"companies in linkmap.rl: {total}",
        f"companies with at least one owner (incoming OWNS): {sum(1 for node in companies if node in parents)}",
        f"companies INCOMPLETE by a branch: {branch_total} ({100 * branch_total / total:.2f}%)",
        f"  of which the branch is only visible past the {CHAIN_DEPTH}-hop chain depth: {extended_only}",
        f"  of which the chain continues past the {SCREEN_DEPTH}-hop limit (no terminal reached): {sum(1 for node in companies if node in found['beyond'])}",
        f"  with a branch ending outside the UK register data (external company): {sum(1 for node in companies if found['external_branch'][node])}",
        f"companies INCOMPLETE by the root rule: {len(gap)}",
        f"  owner unknown or unconfirmed statement: {by_kind['owner_unknown_statement']}",
        f"  only a control record, no ownership stake: {by_kind['control_only']}",
        f"  no owner and no register statement: {by_kind['no_record']}",
        f"companies INCOMPLETE, branch or root rule: {len(affected)} ({100 * len(affected) / total:.2f}%)",
        f"terminal corporate owners (Company with no incoming OWNS that owns a company): {len(terminal_owners)}, of which external {len(owning & external)}",
        f"  of those, with a register statement: {sum(1 for node in terminal_owners if found['flag_types'].get(node))}, with a control record: {sum(1 for node in terminal_owners if node in found['controlled'])}",
        f"shards of {SHARD_COMPANIES} companies by sorted number: {len(shard_shares)}",
        f"shards with at least one INCOMPLETE company: {sum(1 for share in shard_shares if share > 0)}",
        f"share of a shard's companies INCOMPLETE: min {100 * min(shard_shares):.1f}%, median {100 * statistics.median(shard_shares):.1f}%, max {100 * max(shard_shares):.1f}%",
    ]
    OUT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    sys.exit(main())
