import argparse
import sys
from collections import defaultdict
from pathlib import Path

import relate

ROOT = Path(__file__).resolve().parent.parent
DATABASE = ROOT / "linkmap.rl"
RESULTS = ROOT / "results"
MAX_HOPS = 6
STRONG = "(coalesce(l.exact_id, false) OR (l.candidates = 1 AND (NOT l.alias_only OR l.match_strength = 'dob_match') AND NOT coalesce(l.name_lead, false) AND size(split(l.normalised_name, ' ')) >= 2))"
EDGES = ("MATCH (a)-[r:OWNS]->(b:Company) WHERE r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL "
         "RETURN id(a) AS src, id(b) AS dst, r.shares_lo AS lo, r.shares_hi AS hi")
NODE = "MATCH (n) WHERE id(n) = $id RETURN labels(n)[0] AS kind, n.name AS name, n.number AS number"
LISTED = f"MATCH (n)-[l:LISTED_AS]->(:Sanctioned) WHERE {STRONG} RETURN DISTINCT id(n) AS id"


def load(connection):
    edges = defaultdict(list)
    for row in connection.execute(EDGES):
        edges[row["src"]].append((row["dst"], row["lo"] / 100.0, row["hi"] / 100.0))
    listed = {row["id"] for row in connection.execute(LISTED)}
    return edges, listed


def closure(source, edges):
    depth = {source: 0}
    frontier = [source]
    while frontier:
        following = []
        for node in frontier:
            if depth[node] >= MAX_HOPS:
                continue
            for target, _, _ in edges.get(node, ()):
                if target not in depth:
                    depth[target] = depth[node] + 1
                    following.append(target)
        frontier = following
    return set(depth)


def blocked_set(source, edges, members, column):
    blocked = {source}
    totals = defaultdict(float)
    queue = [source]
    while queue:
        node = queue.pop()
        for stake in edges.get(node, ()):
            target = stake[0]
            if target in blocked or target not in members:
                continue
            totals[target] += stake[column]
            if totals[target] * 100 >= 50 - 1e-9:
                blocked.add(target)
                queue.append(target)
    return blocked


def impact(edges, listed):
    rows = []
    for source in edges:
        if source in listed:
            continue
        members = closure(source, edges)
        confirmed = len(blocked_set(source, edges, members, 1)) - 1
        possible = len(blocked_set(source, edges, members, 2)) - 1
        if possible:
            rows.append((confirmed, possible, source, len(members) - 1))
    rows.sort(key=lambda row: (-row[0], -row[1], row[2]))
    return rows


def describe(connection, rows):
    described = []
    for confirmed, possible, source, reached in rows:
        node = connection.execute(NODE, {"id": source}).single()
        described.append((confirmed, possible, source, node["kind"], node["name"], node["number"], reached))
    return described


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--database", type=Path, default=DATABASE)
    parser.add_argument("--top", type=int, default=25)
    args = parser.parse_args()
    connection = relate.connect(str(args.database), read_only=True)
    edges, listed = load(connection)
    ranked = impact(edges, listed)
    rows = describe(connection, ranked[:200])
    connection.close()
    RESULTS.mkdir(exist_ok=True)
    with open(RESULTS / "designation_impact.tsv", "w") as handle:
        handle.write("rank\tkind\tparty\tnumber\tnode_id\tcompanies_at_50_lo\tcompanies_at_50_hi\tcompanies_reached\n")
        for rank, (confirmed, possible, source, kind, name, number, reached) in enumerate(rows[:200], 1):
            handle.write(f"{rank}\t{kind}\t{name}\t{number or ''}\t{source}\t{confirmed}\t{possible}\t{reached}\n")
    lines = [f"parties that own a company with a share band: {len(edges)}",
             f"parties whose designation alone would reach 50% (upper bound) in at least one company: {len(ranked)}",
             f"parties that would put 2 or more companies at a confirmed 50% or more: {sum(1 for row in ranked if row[0] >= 2)}",
             f"parties that would put 10 or more companies at a confirmed 50% or more: {sum(1 for row in ranked if row[0] >= 10)}",
             "convention (OFAC FAQ 401): the party alone is designated; a company it owns 50% or more of, directly or through companies so blocked, is blocked and its stakes count in full; "
             "lo from share-band lower bounds, hi from upper bounds; companies within 6 OWNS hops; counts exclude the party itself and ignore other listed parties (the what-if transaction adds those)"]
    for rank, (confirmed, possible, source, kind, name, number, reached) in enumerate(rows[:args.top], 1):
        lines.append(f"{rank}. {kind} {name} {number or ''} (node {source}): {confirmed} confirmed, {possible} possible, {reached} reached")
    (RESULTS / "designation_impact.txt").write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    sys.exit(main())
