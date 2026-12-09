import argparse
import collections
import csv
import hashlib
import json
import os
import sys
import time
from pathlib import Path

import re

import networkx as nx
import relate

ROOT = Path(__file__).resolve().parents[1]
EDGES = """
MATCH (o)-[r:OWNS]->(c:Company)
WHERE CASE WHEN right(c.number, 1) IN $digits THEN right(c.number, 1) = $digit ELSE $digit = 'other' END
RETURN coalesce(o.key, o.number) AS owner, labels(o)[0] AS owner_kind, coalesce(o.external, false) AS external, c.number AS company,
       r.shares_lo AS lo, r.shares_hi AS hi
"""
LISTED = """
MATCH (n)-[l:LISTED_AS|UK_LISTED_AS]->()
WHERE coalesce(l.exact_id, false) OR (l.candidates = 1 AND (NOT l.alias_only OR l.match_strength = 'dob_match') AND NOT coalesce(l.name_lead, false) AND size(split(l.normalised_name, ' ')) >= 2)
RETURN DISTINCT coalesce(n.key, n.number) AS id
"""
NAMES = "MATCH (c:Company) WHERE c.number IN $numbers RETURN c.number AS number, c.name AS name"


def sha256(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def load(database):
    conn = relate.connect(str(database), read_only=True)
    started = time.time()
    digits = [str(d) for d in range(10)]
    rows = []
    for digit in digits + ["other"]:
        rows += conn.execute(EDGES, {"digits": digits, "digit": digit}).fetchall()
    listed = {row["id"] for row in conn.execute(LISTED).fetchall()}
    return conn, rows, listed, time.time() - started


def build(rows):
    graph = nx.DiGraph()
    kinds = {}
    placeholders = set()
    for row in sorted(rows, key=lambda r: (str(r["owner"]), r["company"])):
        kinds[row["owner"]] = row["owner_kind"]
        if row["external"] and row["owner_kind"] == "Company" and (not re.search(r"[0-9]{3}", row["owner"] or "") or not re.search(r"[1-9]", row["owner"] or "")):
            placeholders.add(row["owner"])
        kinds.setdefault(row["company"], "Company")
        weight = (row["lo"] or 0) / 100.0
        if graph.has_edge(row["owner"], row["company"]):
            weight = max(weight, graph[row["owner"]][row["company"]]["weight"])
        graph.add_edge(row["owner"], row["company"], weight=weight)
    return graph, kinds, placeholders


def rings_members():
    path = ROOT / "results" / "ownership_rings.tsv"
    members = set()
    with open(path) as handle:
        for row in csv.DictReader(handle, delimiter="\t"):
            members.update(row["numbers"].split(";"))
    return members


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--database", default=str(ROOT / "linkmap.rl"))
    parser.add_argument("--out", default=str(ROOT / "results" / "graph_algorithms.txt"))
    parser.add_argument("--tsv", default=str(ROOT / "results" / "graph_algorithms_groups.tsv"))
    args = parser.parse_args()

    conn, rows, listed, read_seconds = load(args.database)
    graph, kinds, placeholders = build(rows)
    lines = [
        "graph algorithms over the OWNS graph of linkmap.rl",
        f"store: {Path(args.database).name} sha256 {sha256(args.database)}",
        "read: relate-db 1.5.0, read-only connection, one Cypher statement in 11 parameterised slices; algorithms: networkx " + nx.__version__,
        "Relate ships no algorithm library (no GDS procedures); the graph is read through the Python package and the algorithms run in process",
        f"OWNS rows read: {len(rows)} in {read_seconds:.1f} s",
        f"nodes: {graph.number_of_nodes()} ({sum(1 for k in kinds.values() if k == 'Person')} Person, {sum(1 for k in kinds.values() if k == 'Company')} Company)",
        f"distinct owner->company edges: {graph.number_of_edges()}",
        "",
    ]

    started = time.time()
    components = sorted(nx.weakly_connected_components(graph), key=len, reverse=True)
    sizes = collections.Counter(len(c) for c in components)
    lines += [
        "weakly connected components (ownership groups: companies and owners linked by any OWNS edge)",
        f"  groups: {len(components)}",
        f"  largest group: {len(components[0])} nodes",
        f"  groups with 2 nodes: {sizes[2]}",
        f"  groups with 10 or more nodes: {sum(n for s, n in sizes.items() if s >= 10)}",
        f"  groups with 100 or more nodes: {sum(n for s, n in sizes.items() if s >= 100)}",
        f"  groups containing a strongly listed party: {sum(1 for c in components if c & listed)}",
        f"  time: {time.time() - started:.1f} s",
        "",
    ]

    started = time.time()
    strong = [c for c in nx.strongly_connected_components(graph) if len(c) > 1]
    cyclic = set().union(*strong) if strong else set()
    rings = rings_members()
    lines += [
        "strongly connected components (ownership loops of any length; the Cypher loop query covers lengths 2 and 3)",
        f"  components with 2 or more nodes: {len(strong)}",
        f"  nodes inside a loop: {len(cyclic)}",
        f"  size histogram: {dict(sorted(collections.Counter(len(c) for c in strong).items()))}",
        f"  companies in results/ownership_rings.tsv: {len(rings)}",
        f"  of those found by SCC: {len(rings & cyclic)}",
        f"  nodes in a loop longer than 3 or in an SCC the 2- and 3-loop query does not list: {len(cyclic - rings)}",
        f"  time: {time.time() - started:.1f} s",
        "  components with 4 or more nodes (not reachable by the 2- and 3-loop Cypher):",
    ]
    long_loops = sorted((sorted(c) for c in strong if len(c) >= 4), key=lambda c: (-len(c), c))
    long_names = {row["number"]: row["name"] for row in conn.execute(NAMES, {"numbers": [n for c in long_loops for n in c]}).fetchall()}
    for component in long_loops:
        lines.append(f"    {len(component)} nodes: " + "; ".join(f"{n} {long_names.get(n) or ''}".strip() for n in component))
    started = time.time()
    cycles = conn.execute((ROOT / "queries" / "ownership_loops_long.cypher").read_text()).fetchall()
    on_cycle = {n for row in cycles for n in row["numbers"]}
    in_big_scc = {n for c in long_loops for n in c}
    lines += [
        "  cross-check in Cypher: queries/ownership_loops_long.cypher (simple cycles of 4 to 14 companies)",
        f"    cycles found: {len(cycles)}, sizes {dict(sorted(collections.Counter(r['size'] for r in cycles).items(), reverse=True))}",
        f"    companies on such a cycle: {len(on_cycle)}; all inside an SCC of 4 or more: {on_cycle <= in_big_scc}",
        f"    SCC members of 4-or-more components on no simple cycle of 4 or more (their loops are 2 or 3 long): {len(in_big_scc - on_cycle)}",
        f"    time: {time.time() - started:.1f} s",
        "",
    ]

    merged = [p for p in placeholders if graph.out_degree(p) > 1]
    lines += [
        "external owners whose registration number is a placeholder (no run of 3 digits or no non-zero digit, such as N/A, NONE, TBC, 00000000)",
        f"  placeholder owner nodes: {len(placeholders)}, owning {sum(graph.out_degree(p) for p in placeholders)} companies",
        f"  placeholder nodes that own more than one company (distinct foreign owners merged on one number): {len(merged)}",
        f"  their OWNS edges: {sum(graph.out_degree(p) for p in merged)}",
        f"  placeholder nodes with an incoming OWNS edge (could join two unrelated chains): {sum(1 for p in placeholders if graph.in_degree(p) > 0)}",
        f"  largest: {', '.join(f'{p} ({graph.out_degree(p)})' for p in sorted(merged, key=graph.out_degree, reverse=True)[:5])}",
        "",
    ]

    started = time.time()
    control = nx.pagerank(graph.reverse(copy=False), alpha=0.85, weight="weight")
    top = sorted(((n, s) for n, s in control.items() if n not in placeholders), key=lambda item: item[1], reverse=True)[:15]
    reach = {node: len(nx.descendants(graph, node)) for node, _ in top}
    names = {row["number"]: row["name"] for row in conn.execute(NAMES, {"numbers": [n for n, _ in top]}).fetchall()}
    lines += [
        "PageRank on reversed OWNS edges, weighted by the lower stake bound (score flows from each company up to its owners)",
        "  top 15 by score, placeholder-number owners left out, with the number of companies each reaches downstream",
    ]
    for rank, (node, score) in enumerate(top, 1):
        label = names.get(node) or node
        lines.append(f"  {rank:2d}. {kinds.get(node, '?'):7s} {node:40.40s} {str(label)[:48]:48s} score {score:.6f} reaches {reach[node]}")
    lines.append(f"  time: {time.time() - started:.1f} s")
    lines.append("")

    started = time.time()
    biggest = graph.subgraph(components[0]).to_undirected()
    biggest = nx.convert_node_labels_to_integers(nx.Graph(sorted(biggest.edges(data=True), key=lambda e: (str(e[0]), str(e[1])))), ordering="sorted")
    communities = nx.community.louvain_communities(biggest, weight="weight", seed=7)
    modularity = nx.community.modularity(biggest, communities, weight="weight")
    lines += [
        "Louvain communities inside the largest ownership group (undirected, weight = lower stake bound, seed 7)",
        f"  communities: {len(communities)}",
        f"  largest community: {max(len(c) for c in communities)} nodes",
        f"  modularity: {modularity:.4f}",
        f"  time: {time.time() - started:.1f} s",
    ]

    with open(args.tsv, "w", newline="") as handle:
        writer = csv.writer(handle, delimiter="\t")
        writer.writerow(["rank", "nodes", "companies", "persons", "listed_members", "sample_companies"])
        for rank, component in enumerate(components[:200], 1):
            companies = sorted(n for n in component if kinds.get(n) == "Company")
            writer.writerow([rank, len(component), len(companies), len(component) - len(companies),
                             len(component & listed), ";".join(companies[:5])])
    lines.append("")
    lines.append(f"top 200 groups: {Path(args.tsv).relative_to(ROOT)}")
    Path(args.out).write_text("\n".join(lines) + "\n")
    print("\n".join(lines))
    print(json.dumps({"scc_nodes": len(cyclic), "rings_found": len(rings & cyclic)}))


if __name__ == "__main__":
    if os.environ.get("PYTHONHASHSEED") != "0":
        os.execve(sys.executable, [sys.executable] + sys.argv, {**os.environ, "PYTHONHASHSEED": "0"})
    main()
