import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from build_graph import REGISTER_PREFIXES

RELATE = os.environ.get("RELATE", "relate")
NUMBER = r"([0-9][0-9,\.]*)"

SPECS = [
    ("base graph", "Company nodes", "graph_counts.txt", r"^nodes Company: " + NUMBER),
    ("base graph", "external Company nodes", "graph_counts.txt", r"^nodes Company external=true: " + NUMBER),
    ("base graph", "Person nodes", "graph_counts.txt", r"^nodes Person: " + NUMBER),
    ("base graph", "OWNS", "graph_counts.txt", r"^relationships OWNS: " + NUMBER),
    ("base graph", "CONTROLS", "graph_counts.txt", r"^relationships CONTROLS: " + NUMBER),
    ("base graph", "Person-OWNS-Company-OWNS-Company chain paths", "graph_counts.txt", r"^chain paths: " + NUMBER),
    ("base graph", "Company nodes with no name", "graph_counts.txt", r"^nodes Company with null name: " + NUMBER),
    ("base graph", "base store bytes after compaction", "graph_counts.txt", r"\.rl bytes: " + NUMBER),
    ("register flags", "HAS_FLAG edges", "psc_flags_counts.txt", r"^HAS_FLAG edges: " + NUMBER),
    ("register flags", "companies with a current flag", "psc_flags_counts.txt", r"companies in store with at least one current flag: " + NUMBER),
    ("person matching", "vector search rows returned", "person_matching_build.txt", r"^vector search rows returned .*?: " + NUMBER),
    ("person matching", "OFAC person edges after, total", "person_matching_build.txt", r"^after LISTED_AS person edges total: (edges \d+, persons \d+)"),
    ("person matching", "UK person edges after, total", "person_matching_build.txt", r"^after UK_LISTED_AS person edges total: (edges \d+, persons \d+)"),
    ("ceased stakes", "OWNED edges", "ceased_edges_counts.txt", r"^OWNED_edges: " + NUMBER),
    ("ownership loops", "pairs (A owns B and B owns A)", "ownership_rings.txt", r"^pairs \(A owns B and B owns A\): " + NUMBER),
    ("ownership loops", "three-company loops", "ownership_rings.txt", r"^three-company loops \(A owns B, B owns C, C owns A\): " + NUMBER),
    ("ownership loops", "loops in all (the 389)", "ownership_rings.txt", r"^loops in all: (\d+)"),
    ("ownership loops", "distinct companies in a loop (the 759)", "ownership_rings.txt", r"^loops in all: \d+, on " + NUMBER),
    ("ownership loops", "loops with a trustee, nominee, custodian or EOT member", "ownership_rings.txt", r"^loops with a trustee, nominee, custodian or EOT company among the members \(by name\): " + NUMBER),
    ("what-if", "agree with a clean rollback (the 8 of 8)", "what_if_check.txt", r"^agree with a clean rollback: (\d+ of \d+)"),
    ("what-if", "rank 2 party", "what_if_check.txt", r"^2\. (.*?): ranking"),
    ("what-if", "rank 2 companies at a confirmed 50%", "what_if_check.txt", r"^2\. .*?: ranking (\d+)"),
    ("hold-out eval", "candidate pool", "eval_results.txt", r"^candidate pool \(single direct edge and a 2\+ hop chain also present\): " + NUMBER),
    ("hold-out eval", "frozen set sha256", "eval_results.txt", r"^sha256: ([0-9a-f]{64})"),
    ("hold-out eval", "confirmed (the 158 of 500)", "eval_results.txt", r"LinkMap confirmed \(eff_lo >= 25\): " + NUMBER),
    ("hold-out eval", "possible only", "eval_results.txt", r"LinkMap possible only \(eff_hi >= 25, eff_lo < 25\): " + NUMBER),
    ("hold-out eval", "missed", "eval_results.txt", r"LinkMap missed: " + NUMBER),
    ("usefulness", "corporate-only companies (the 460,100)", "usefulness.txt", r"Companies with a corporate-only PSC page: " + NUMBER),
    ("usefulness", "named person, confirmed (the 124,042)", "usefulness.txt", r"Named natural person, confirmed \(eff_lo >= 25\): " + NUMBER),
    ("usefulness", "confirmed or possible", "usefulness.txt", r"Confirmed or possible: " + NUMBER),
    ("one designation away", "companies reached by one designation", "one_away_counts.txt", r"companies reached at a confirmed 50% by at least one single designation: " + NUMBER),
    ("INCOMPLETE", "companies INCOMPLETE by a branch", "incomplete_counts.txt", r"companies INCOMPLETE by a branch: " + NUMBER),
    ("INCOMPLETE", "companies INCOMPLETE, branch or root rule", "incomplete_counts.txt", r"companies INCOMPLETE, branch or root rule: " + NUMBER),
    ("INCOMPLETE", "branch ends at an external company", "incomplete_counts.txt", r"with a branch ending outside the UK register data \(external company\): " + NUMBER),
    ("GLEIF layer", "UK LEIs with a parent absent from the PSC chain (the 3,108)", "gleif_layer_counts.txt", r"absent from their PSC chain \(8 hops, OWNS or CONTROLS\): " + NUMBER),
    ("GLEIF layer", "UK LEIs matched to a Company", "gleif_layer_counts.txt", r"matched to a Company node by number: " + NUMBER),
    ("GLEIF layer", "HAS_LEI and CONSOLIDATES", "gleif_layer_counts.txt", r"LegalEntity nodes: \d+; (HAS_LEI edges: \d+; CONSOLIDATES edges: \d+)"),
    ("extension", "relate run linkmap against the base build", "extension_counts.txt", r"^verdict: (\w+)"),
    ("contracts", "awards and award-to-company links stored", "contracts_import_rebuild.txt", r"^stored: (.*)"),
]

STORE_QUERIES = [
    ("short letter-prefixed Company numbers (a register prefix and under 8 characters)",
     "MATCH (c:Company) WHERE c.number =~ '(" + "|".join(sorted(REGISTER_PREFIXES)) + ")[0-9]{1,6}' AND size(c.number) < 8 RETURN count(c) AS n"),
    ("Company nodes keyed on placeholder number + name + country",
     "MATCH (c:Company) WHERE c.number CONTAINS '~' RETURN count(c) AS n"),
    ("companies owned or controlled by the bare placeholder numbers N/A, 00000000, NOT APPLICABLE, NA, NONE",
     "MATCH (c:Company)-[:OWNS|CONTROLS]->(x:Company) WHERE c.number IN ['N/A', '00000000', 'NOT APPLICABLE', 'NA', 'NONE'] RETURN count(DISTINCT x) AS n"),
    ("largest number of companies under one external owner",
     "MATCH (c:Company {external: true})-[:OWNS|CONTROLS]->(x:Company) WITH c, count(DISTINCT x) AS n RETURN max(n) AS n"),
    ("awards whose supplier has an owner within 6 OWNS or CONTROLS hops (one statement, award to supplier to chain)",
     "MATCH (a:Award)-[:AWARDED_TO]->(s:Company) WHERE EXISTS { MATCH (s)<-[:OWNS|CONTROLS*1..6]-() } RETURN count(DISTINCT a) AS n"),
]


def read(directory, name):
    path = directory / name
    return path.read_text() if path.exists() else None


def first(text, pattern):
    if text is None:
        return "n/a (file absent)"
    found = re.search(pattern, text, re.MULTILINE)
    return found[1].strip() if found else "n/a (line absent)"


def comparable(value):
    try:
        return float(value.replace(",", ""))
    except ValueError:
        return value


def schema(directory):
    text = read(directory, "schema_counts.json")
    return json.loads(text) if text else {"nodes": {}, "relationships": {}}


def store_value(store, statement):
    if store is None:
        return "n/a (no store given)"
    result = subprocess.run([RELATE, "--database", str(store), "--read-only", "--mode", "jsonl", "--timeout", "1800000", statement],
                            capture_output=True, text=True)
    rows = [json.loads(line) for line in result.stdout.splitlines() if line.startswith("{")]
    return str(rows[0]["n"]) if rows and "n" in rows[0] else f"error: {(result.stderr or result.stdout).strip()[:120]}"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--before", type=Path, required=True)
    parser.add_argument("--after", type=Path, required=True)
    parser.add_argument("--old-store", type=Path)
    parser.add_argument("--new-store", type=Path)
    parser.add_argument("--out", type=Path, default=ROOT / "results" / "rebuild_compare.txt")
    parser.add_argument("--command", default="")
    args = parser.parse_args()
    lines = [f"command: {args.command or 'python3 scripts/rebuild_compare.py --before ' + str(args.before) + ' --after ' + str(args.after)}",
             "Relate by Neo4j Hackathon: LinkMap. Store rebuild, before and after",
             "before: the committed store (b12be0c7...) measured with the same scripts as after; after: scripts/rebuild_store.sh output",
             "every value is read from the named results file in each folder, or from a read-only query on each store",
             "sanctions-dependent results (ofac50, four regimes, OFAC and UK verdicts, independent walk, agent oracle, web parity, shards) are left out: scripts/ofac_country_guard.py changed OFAC matching after this rebuild, so they must be measured on the guarded store", ""]
    before_info, after_info = (json.loads(read(d, "store_info.json") or "{}") for d in (args.before, args.after))
    lines += ["== store ==", "item | before | after | changed"]
    for key in ("bytes", "sha256"):
        b, a = str(before_info.get(key, "n/a")), str(after_info.get(key, "n/a"))
        lines.append(f"{key} | {b} | {a} | {'CHANGED' if b != a else 'same'}")
    lines += ["", "== nodes and relationships (results/schema_counts.json) ==", "kind | name | before | after | change"]
    before_schema, after_schema = schema(args.before), schema(args.after)
    for kind in ("nodes", "relationships"):
        for name in sorted(set(before_schema[kind]) | set(after_schema[kind])):
            b, a = before_schema[kind].get(name, 0), after_schema[kind].get(name, 0)
            lines.append(f"{kind} | {name} | {b} | {a} | {a - b:+d}")
    lines += ["", "== headline numbers ==", "group | number (file) | before | after | changed"]
    changed = 0
    for group, label, name, pattern in SPECS:
        b, a = first(read(args.before, name), pattern), first(read(args.after, name), pattern)
        differs = comparable(b) != comparable(a)
        changed += differs
        lines.append(f"{group} | {label} ({name}) | {b} | {a} | {'CHANGED' if differs else 'same'}")
    lines.append(f"headline rows: {len(SPECS)}, changed: {changed}")
    lines += ["", "== store queries (read-only, same statement on both stores) ==", "query | before | after"]
    for label, statement in STORE_QUERIES:
        lines.append(f"{label} | {store_value(args.old_store, statement)} | {store_value(args.new_store, statement)}")
    args.out.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
