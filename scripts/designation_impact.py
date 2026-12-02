import argparse
import sys
from collections import defaultdict
from pathlib import Path

import relate

ROOT = Path(__file__).resolve().parent.parent
DATABASE = ROOT / "linkmap.rl"
RESULTS = ROOT / "results"
MAX_HOPS = 6
STRONG = "(coalesce(l.exact_id, false) OR (l.candidates = 1 AND NOT l.alias_only AND size(split(l.normalised_name, ' ')) >= 2))"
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


def reach(source, edges, listed):
    total = defaultdict(lambda: [0.0, 0.0])

    def walk(node, lo, hi, used, depth):
        for index, (target, share_lo, share_hi) in enumerate(edges.get(node, ())):
            edge = (node, index)
            if edge in used:
                continue
            path_lo, path_hi = lo * share_lo, hi * share_hi
            total[target][0] += path_lo
            total[target][1] += path_hi
            if depth < MAX_HOPS and target not in listed:
                walk(target, path_lo, path_hi, used | {edge}, depth + 1)

    walk(source, 1.0, 1.0, frozenset(), 1)
    return total


def impact(edges, listed):
    rows = []
    for source in edges:
        if source in listed:
            continue
        total = reach(source, edges, listed)
        confirmed = sum(1 for target, (lo, _) in total.items() if target != source and lo * 100 >= 50)
        possible = sum(1 for target, (_, hi) in total.items() if target != source and hi * 100 >= 50)
        if possible:
            rows.append((confirmed, possible, source, len(total)))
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
             "convention: per chain lo = product of shares_lo/100, summed across chains, up to 6 OWNS hops, chains stop at strongly listed parties; "
             "counts exclude the party itself and ignore stakes held through other blockers (the what-if transaction adds those)"]
    for rank, (confirmed, possible, source, kind, name, number, reached) in enumerate(rows[:args.top], 1):
        lines.append(f"{rank}. {kind} {name} {number or ''} (node {source}): {confirmed} confirmed, {possible} possible, {reached} reached")
    (RESULTS / "designation_impact.txt").write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    sys.exit(main())
