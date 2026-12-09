import argparse
import hashlib
import json
import os
import subprocess
import sys
from collections import defaultdict, deque
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")

ROOT = Path(__file__).resolve().parent.parent
DATABASE = ROOT / "linkmap.rl"
OUTPUT = ROOT / "results" / "support_set.txt"
SCREEN = ROOT / "queries" / "ofac_50_all.cypher"
RELATE = os.environ.get("RELATE", str(Path.home() / ".local" / "bin" / "relate"))
STRONG = ("(coalesce(l.exact_id, false) OR (NOT coalesce(l.country_conflict, false) AND l.candidates = 1 "
          "AND (NOT l.alias_only OR l.match_strength = 'dob_match') AND NOT coalesce(l.name_lead, false) AND size(split(l.normalised_name, ' ')) >= 2))")
HOPS = 6
ROUNDS = 8
LABEL = "coalesce(CASE WHEN {v}:Company THEN coalesce({v}.name + ' (' + {v}.number + ')', {v}.number) ELSE {v}.name END, elementId({v}))"
LISTINGS = (f"MATCH (s)-[l:LISTED_AS]->(x:Sanctioned) WHERE {STRONG}\n"
            f"RETURN elementId(l) AS rel, elementId(s) AS party, {LABEL.format(v='s')} AS party_name, labels(s)[0] AS kind,\n"
            "       x.name AS entry, x.sdn_id AS sdn_id, x.programs AS programs, l.method AS method, l.match_strength AS strength")
EDGES = (f"MATCH (s)-[l:LISTED_AS]->(:Sanctioned) WHERE {STRONG}\nWITH DISTINCT s\n"
         f"MATCH (s)-[:OWNS*0..{HOPS}]->(n)\nWITH DISTINCT n\n"
         "MATCH (n)-[r:OWNS]->(m:Company)\n"
         f"RETURN DISTINCT elementId(r) AS rel, elementId(n) AS owner, {LABEL.format(v='n')} AS owner_name,\n"
         f"       elementId(m) AS owned, {LABEL.format(v='m')} AS owned_name, m.number AS owned_number,\n"
         "       r.shares_lo AS shares_lo, r.shares_hi AS shares_hi, r.notified_on AS notified_on")
SIZE = ("MATCH (n) RETURN 'nodes' AS what, count(n) AS n UNION ALL "
        "MATCH ()-[r]->() RETURN 'relationships' AS what, count(r) AS n")


def run(database, statement):
    command = [RELATE, "--database", str(database), "--read-only", "--mode", "jsonl", "--timeout", "600000", statement]
    result = subprocess.run(command, check=True, capture_output=True, text=True)
    return [json.loads(line) for line in result.stdout.splitlines() if line.startswith("{")]


def sha256(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def has_shares(edge):
    return edge["shares_lo"] is not None and edge["shares_hi"] is not None


def screen(listings, edges):
    listed = {row["party"] for row in listings}
    out_edges = defaultdict(list)
    in_edges = defaultdict(list)
    for edge in edges:
        out_edges[edge["owner"]].append(edge)
        in_edges[edge["owned"]].append(edge)
    depth = {node: 0 for node in listed}
    closure = set()
    queue = deque(listed)
    while queue:
        node = queue.popleft()
        if depth[node] == HOPS:
            continue
        for edge in out_edges[node]:
            closure.add(edge["owned"])
            if edge["owned"] not in depth:
                depth[edge["owned"]] = depth[node] + 1
                queue.append(edge["owned"])

    def total(company, blocked, bound):
        return sum(edge[bound] for edge in in_edges[company] if edge["owner"] in blocked and has_shares(edge))

    blocked_lo, blocked_hi = set(listed), set(listed)
    for _ in range(ROUNDS):
        blocked_lo, blocked_hi = (
            blocked_lo | {c for c in closure if c not in blocked_lo and total(c, blocked_lo, "shares_lo") >= 50},
            blocked_hi | {c for c in closure if c not in blocked_hi and total(c, blocked_hi, "shares_hi") >= 50},
        )
    verdicts = {}
    for target in closure:
        stakes = [edge for edge in in_edges[target] if edge["owner"] in blocked_hi and has_shares(edge)]
        hi = min(100.0, float(sum(edge["shares_hi"] for edge in stakes)))
        lo = min(100.0, float(sum(edge["shares_lo"] for edge in stakes if edge["owner"] in blocked_lo)))
        if hi > 0 and hi >= 50:
            verdicts[target] = {"lo_pct": lo, "hi_pct": hi, "confirmed": lo >= 50}
    return verdicts, blocked_lo, listed, in_edges


def facts_used(target, blocked_lo, listed, in_edges, listings_of):
    used, seen, stack = [], {target}, [target]
    while stack:
        node = stack.pop()
        for edge in in_edges[node]:
            owner = edge["owner"]
            if owner not in blocked_lo or not has_shares(edge):
                continue
            used.append(("owns", edge["rel"]))
            if owner in seen:
                continue
            seen.add(owner)
            if owner in listed:
                used += [("listing", row["rel"]) for row in listings_of[owner]]
            else:
                stack.append(owner)
    return list(dict.fromkeys(used))


def describe(fact, edges_by_rel, listings_by_rel):
    kind, rel = fact
    if kind == "owns":
        edge = edges_by_rel[rel]
        return (f"{edge['owner_name']} -> {edge['owned_name']}, band {edge['shares_lo']}-{edge['shares_hi']}%, "
                f"source: PSC statement on {edge['owned_number']} notified {edge['notified_on']}, relationship {rel}")
    row = listings_by_rel[rel]
    return (f"{row['party_name']} -> OFAC SDN {row['sdn_id']} {row['entry']} [{row['programs']}], "
            f"list match: {row['method']} ({row['strength']}), relationship {rel}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--database", type=Path, default=DATABASE)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()

    hash_before = sha256(args.database)
    size = {row["what"]: row["n"] for row in run(args.database, SIZE)}
    listings = run(args.database, LISTINGS)
    edges = run(args.database, EDGES)
    stored = {row["number"]: row for row in run(args.database, SCREEN.read_text())}
    hash_after = sha256(args.database)

    edges_by_rel = {edge["rel"]: edge for edge in edges}
    listings_by_rel = {row["rel"]: row for row in listings}
    listings_of = defaultdict(list)
    for row in listings:
        listings_of[row["party"]].append(row)
    number_of = {edge["owned"]: edge["owned_number"] for edge in edges}
    name_of = {edge["owned"]: edge["owned_name"] for edge in edges}

    verdicts, blocked_lo, listed, in_edges = screen(listings, edges)
    confirmed = sorted((node for node, row in verdicts.items() if row["confirmed"]), key=lambda node: number_of[node])
    recomputed = {number_of[node]: verdicts[node] for node in verdicts}
    stored_confirmed = {number for number, row in stored.items() if row["confirmed"]}
    mismatches = sorted(number for number in set(recomputed) | set(stored)
                        if number not in recomputed or number not in stored
                        or recomputed[number]["confirmed"] != stored[number]["confirmed"]
                        or abs(recomputed[number]["lo_pct"] - stored[number]["lo_pct"]) > 1e-9
                        or abs(recomputed[number]["hi_pct"] - stored[number]["hi_pct"]) > 1e-9)
    if mismatches or {number_of[node] for node in confirmed} != stored_confirmed:
        sys.exit(f"verdict mismatch with the stored screening on: {', '.join(mismatches) or 'confirmed set'}")

    all_facts = [("owns", edge["rel"]) for edge in edges] + [("listing", row["rel"]) for row in listings]
    unblocks = defaultdict(set)
    for fact in all_facts:
        kept_edges = [edge for edge in edges if ("owns", edge["rel"]) != fact]
        kept_listings = [row for row in listings if ("listing", row["rel"]) != fact]
        after, _, _, _ = screen(kept_listings, kept_edges)
        for node in confirmed:
            if not after.get(node, {}).get("confirmed", False):
                unblocks[node].add(fact)

    lines = [
        "support set: the stored facts each OFAC 50% BLOCKED (confirmed) verdict rests on",
        "method: scripts/support_set.py reads the store read-only with relate, extracts every strong LISTED_AS match "
        f"(the weak-match rule of scripts/ofac50.py) and every OWNS edge leaving a node within {HOPS} OWNS hops of a "
        f"strongly listed party, and re-runs queries/ofac_50_all.cypher in Python: closure of {HOPS} hops, {ROUNDS} "
        "simultaneous rounds, a company blocked at the lower bounds when the share-band lower bounds of its blocked owners "
        "sum to 50 or more, confirmed when its aggregate lower bound reaches 50.",
        "facts used: walking up from the company, each OWNS edge whose owner is blocked at the lower bounds, and, where "
        "that owner is a listed party, each of its strong list matches; a listed owner ends the walk. CONTROLS edges carry "
        "no stake and do not enter the OFAC test, so none is used.",
        "critical: a fact (among all extracted facts) whose removal alone, with everything else re-run, leaves the "
        "company not confirmed (aggregate lower bound below 50).",
        "under each company, a line starting '-' is a critical fact and a line starting '+' is another fact used.",
        f"store: {args.database.name}, nodes {size['nodes']}, relationships {size['relationships']}",
        f"store sha256 before: {hash_before}",
        f"store sha256 after:  {hash_after}",
        f"store unchanged: {hash_before == hash_after}",
        f"extracted: strong list matches {len(listings)} on {len(listed)} listed parties, OWNS edges {len(edges)}",
        f"cross-check: recomputed with nothing removed vs queries/ofac_50_all.cypher on the store: "
        f"{len(recomputed)} companies with hi >= 50 each, {len(confirmed)} confirmed each, mismatches {len(mismatches)}",
        "",
    ]
    union_used, total_used, total_critical, single = set(), 0, 0, []
    outside_used = 0
    for index, node in enumerate(confirmed, 1):
        used = facts_used(node, blocked_lo, listed, in_edges, listings_of)
        critical = [fact for fact in all_facts if fact in unblocks[node]]
        outside_used += sum(fact not in used for fact in critical)
        union_used.update(rel for _, rel in used)
        total_used += len(used)
        total_critical += len(critical)
        if len(critical) == 1:
            single.append(number_of[node])
        row = verdicts[node]
        listed_note = "; also on the list itself" if node in listed else ""
        lines.append(f"{index}. {name_of[node]}: aggregate {row['lo_pct']:.2f}% to {row['hi_pct']:.2f}%{listed_note}")
        lines.append(f"   facts used: {len(used)}; critical: {len(critical)}")
        lines += [f"   - {describe(fact, edges_by_rel, listings_by_rel)}" for fact in critical]
        lines += [f"   + {describe(fact, edges_by_rel, listings_by_rel)}" for fact in sorted(used, key=str) if fact not in critical]
        if len(critical) == 1:
            lines.append(f"   This block rests on {len(used)} stored facts; removing this 1 unblocks it, and removing any other alone leaves it blocked.")
        elif critical:
            lines.append(f"   This block rests on {len(used)} stored facts; removing any one of these {len(critical)} unblocks it.")
        else:
            lines.append(f"   This block rests on {len(used)} stored facts; removing any one alone leaves it blocked.")
        lines.append("")
    fewest = min(len(unblocks[node]) for node in confirmed)
    lines += [
        f"totals across the {len(confirmed)} blocked companies:",
        f"facts used (summed per company): {total_used}",
        f"distinct stored relationships used: {len(union_used)}",
        f"critical facts (summed per company): {total_critical}",
        f"distinct critical relationships: {len(set().union(*unblocks.values()))}",
        f"companies resting on a single critical stored fact (exactly 1 fact whose removal unblocks it): {len(single)}",
        f"companies whose used set is a single stored fact: {sum(len(facts_used(node, blocked_lo, listed, in_edges, listings_of)) == 1 for node in confirmed)}",
        f"companies with no single critical fact: {sum(not unblocks[node] for node in confirmed)}",
        f"fewest critical facts for one company: {fewest} ({', '.join(number_of[node] for node in confirmed if len(unblocks[node]) == fewest)})",
        f"most critical facts for one company: {max(len(unblocks[node]) for node in confirmed)}",
        f"critical facts outside the used set: {outside_used}",
        f"share of the store's relationships the {len(confirmed)} verdicts rest on: {len(union_used)} of {size['relationships']} "
        f"= {100 * len(union_used) / size['relationships']:.4f}%",
    ]
    args.output.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
