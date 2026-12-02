import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_graph

ROOT = Path(__file__).resolve().parent.parent
STORE_LINE = re.compile(r"^(nodes|relationships) ([^:]+): (\d+)$")


def rows(database, statement):
    result = subprocess.run(
        [build_graph.RELATE, "--database", str(database), "--read-only", "--mode", "jsonl", statement],
        check=True, capture_output=True, text=True)
    return [json.loads(line) for line in result.stdout.splitlines() if line.strip()]


def scalar(database, statement):
    return next(iter(rows(database, statement)[0].values()))


def store_counts(database):
    counts = {}
    for row in rows(database, "MATCH (n) RETURN labels(n)[0] AS label, count(*) AS n ORDER BY label"):
        counts[f"nodes {row['label']}"] = row["n"]
    counts["nodes Company external=true"] = scalar(database, "MATCH (c:Company) WHERE c.external RETURN count(*) AS n")
    for row in rows(database, "MATCH ()-[r]->() RETURN type(r) AS type, count(*) AS n ORDER BY type"):
        counts[f"relationships {row['type']}"] = row["n"]
    counts["chain paths"] = scalar(
        database, "MATCH (p:Person)-[:OWNS]->(c:Company)-[:OWNS]->(d:Company) RETURN count(*) AS n")
    counts["nodes Company with null name"] = scalar(
        database, "MATCH (c:Company) WHERE c.name IS NULL RETURN count(*) AS n")
    return counts


def reference_counts(path):
    counts = {}
    for line in path.read_text().splitlines():
        found = STORE_LINE.match(line)
        if found:
            counts[f"{found[1]} {found[2]}"] = int(found[3])
        elif line.startswith("chain paths: "):
            counts["chain paths"] = int(line.split(": ")[1])
        elif line.startswith("nodes Company with null name: "):
            counts["nodes Company with null name"] = int(line.split(": ")[1])
    return counts


def property_counts(database):
    counts = {}
    for row in rows(database, "MATCH (n) RETURN DISTINCT labels(n)[0] AS label"):
        for entry in rows(database, f"MATCH (n:{row['label']}) UNWIND keys(n) AS k RETURN k, count(*) AS n"):
            counts[f"node {row['label']}.{entry['k']} set"] = entry["n"]
    for row in rows(database, "MATCH ()-[r]->() RETURN DISTINCT type(r) AS type"):
        for entry in rows(database, f"MATCH ()-[r:{row['type']}]->() UNWIND keys(r) AS k RETURN k, count(*) AS n"):
            counts[f"relationship {row['type']}.{entry['k']} set"] = entry["n"]
    return counts


def listing_counts(database):
    lines = build_graph.listing_counts(database, "LISTED_AS") + build_graph.listing_counts(database, "UK_LISTED_AS")
    return {line.rsplit(": ", 1)[0]: line.rsplit(": ", 1)[1] for line in lines}


def index_names(database):
    found = rows(database, "SHOW INDEXES YIELD name, type, labelsOrTypes, properties "
                           "RETURN type, labelsOrTypes, properties ORDER BY type, labelsOrTypes, properties")
    return sorted(json.dumps([row["type"], row["labelsOrTypes"], row["properties"]]) for row in found)


def compare(title, pairs, lines):
    lines.append(title)
    mismatches = 0
    for key in sorted(set(pairs[0]) | set(pairs[1])):
        reference, extension = pairs[0].get(key), pairs[1].get(key)
        verdict = "match" if str(reference) == str(extension) else "MISMATCH"
        mismatches += verdict != "match"
        lines.append(f"{key} | {reference} | {extension} | {verdict}")
    return mismatches


def store_bytes(path):
    return path.stat().st_size if path.is_file() else sum(f.stat().st_size for f in path.rglob("*") if f.is_file())


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--extension-db", type=Path, required=True)
    parser.add_argument("--reference-counts", type=Path, default=ROOT / "results" / "graph_counts.txt")
    parser.add_argument("--reference-db", type=Path)
    parser.add_argument("--final-db", type=Path)
    parser.add_argument("--out", type=Path, default=ROOT / "results" / "extension_counts.txt")
    args = parser.parse_args()
    extension = store_counts(args.extension_db)
    reference = store_counts(args.reference_db) if args.reference_db else reference_counts(args.reference_counts)
    lines = [f"reference counts: {args.reference_db.name if args.reference_db else args.reference_counts.name}",
             f"extension store: {args.extension_db.name} (relate run linkmap)",
             "key | reference | extension | verdict"]
    mismatches = compare("== graph counts ==", ({key: reference[key] for key in reference}, extension), lines)
    if args.reference_db:
        lines.append(f"reference store: {args.reference_db.name}")
        mismatches += compare("== listed-as counts ==", (listing_counts(args.reference_db), listing_counts(args.extension_db)), lines)
        mismatches += compare("== property counts ==", (property_counts(args.reference_db), property_counts(args.extension_db)), lines)
        mismatches += compare("== indexes ==", ({name: 1 for name in index_names(args.reference_db)},
                                                {name: 1 for name in index_names(args.extension_db)}), lines)
    if args.final_db:
        lines.append(f"final store: {args.final_db.name} (build_graph.py with the F3 person-matching and F4 ceased-owner steps)")
        lines.append("The extension does not run these two steps. F3 needs the store itself (vector SEARCH over the loaded persons), and the extension protocol never gives it the store path. F4 reads data/work/psc_ceased_N.tsv and writes results/ files. The two compared stores above are therefore the build without those steps, and the lines below are what the final store adds.")
        mismatches += compare("== added by F3 and F4, extension vs final store (differences expected) ==", (store_counts(args.final_db), extension), lines) * 0
    lines.append(f"store bytes (not compared): extension {store_bytes(args.extension_db)}"
                 + (f", reference {store_bytes(args.reference_db)}" if args.reference_db else ""))
    lines.append(f"verdict: {'MATCH' if not mismatches else f'MISMATCH ({mismatches} differing lines)'}")
    args.out.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
