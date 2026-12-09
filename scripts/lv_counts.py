import argparse
import csv
import json
import subprocess
import sys
import tempfile
import time
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import sanctions_verdicts as sv
import four_regimes as fr
from import_lv import match_name

ROOT = Path(__file__).resolve().parent.parent
DATABASE = ROOT / "data/work/linkmap-lv.rl"
OUT = ROOT / "results/lv_counts.txt"
FOUR_COUNTS = ROOT / "results/lv_four_regime_counts.txt"
FOUR_TSV = ROOT / "results/lv_four_regime_verdicts.tsv"
UK_NAMES = ROOT / "data/work/company_names.csv"
STRONG = {
    "LISTED_AS": "coalesce(l.exact_id, false) OR (l.candidates = 1 AND (NOT l.alias_only OR l.match_strength = 'dob_match') AND NOT coalesce(l.name_lead, false) AND size(split(l.normalised_name, ' ')) >= 2)",
    "UK_LISTED_AS": "coalesce(l.exact_id, false) OR (l.candidates = 1 AND (NOT l.alias_only OR l.match_strength = 'dob_match') AND NOT coalesce(l.name_lead, false) AND size(split(l.normalised_name, ' ')) >= 2)",
    "EU_LISTED_AS": "coalesce(l.exact_id, false) OR (NOT coalesce(l.country_conflict, false) AND l.candidates = 1 AND (NOT l.alias_only OR l.match_strength = 'dob_match') AND NOT coalesce(l.name_lead, false) AND size(split(l.normalised_name, ' ')) >= 2)",
}
REGIME_OF = {"LISTED_AS": "OFAC", "UK_LISTED_AS": "UK", "EU_LISTED_AS": "EU"}
QUERY_OF = {"ofac": "ofac_50", "uk": "uk_owned_or_controlled", "eu": "eu_owned_or_controlled"}


def q(statement, parameters=None):
    return sv.run(DATABASE, statement, parameters)


def one(statement):
    return next(iter(q(statement)[0].values()))


def store_lines():
    lines = ["Store"]
    lines.append(f"  companies (all Company nodes): {one('MATCH (c:Company) RETURN count(c) AS n')}")
    latvian = one("MATCH (c:Company) WHERE c.jurisdiction = 'LV' RETURN count(c) AS n")
    lines.append(f"  Latvian-registered companies: {latvian}")
    foreign = one("MATCH (c:Company) WHERE c.jurisdiction = 'foreign' RETURN count(c) AS n")
    lines.append(f"  foreign corporate owners (no Latvian number): {foreign}")
    lines.append(f"  persons: {one('MATCH (p:Person) RETURN count(p) AS n')}")
    lines.append(f"  owners with an OWNS edge (persons + companies): {one('MATCH (o)-[:OWNS]->() RETURN count(DISTINCT o) AS n')}")
    lines.append(f"  OWNS edges: {one('MATCH ()-[r:OWNS]->() RETURN count(r) AS n')}; from persons {one('MATCH (:Person)-[r:OWNS]->() RETURN count(r) AS n')}; from companies {one('MATCH (:Company)-[r:OWNS]->() RETURN count(r) AS n')}")
    lines.append(f"  companies with at least one shareholder: {one('MATCH ()-[:OWNS]->(c:Company) RETURN count(DISTINCT c) AS n')}")
    lines.append(f"  companies with a corporate shareholder: {one('MATCH (:Company)-[:OWNS]->(c:Company) RETURN count(DISTINCT c) AS n')}")
    foreign_owned = one("MATCH (f:Company)-[:OWNS]->(c:Company) WHERE f.jurisdiction = 'foreign' RETURN count(DISTINCT c) AS n")
    lines.append(f"  companies with a foreign corporate shareholder: {foreign_owned}")
    lines.append(f"  two-hop chains Person-OWNS->Company-OWNS->Company: {one('MATCH (:Person)-[:OWNS]->(:Company)-[:OWNS]->(:Company) RETURN count(*) AS n')}")
    lines.append(f"  BENEFICIAL_OWNER edges (declared, no percentage): {one('MATCH ()-[r:BENEFICIAL_OWNER]->() RETURN count(r) AS n')}")
    return lines


def listing_lines():
    lines = ["Strong list edges (the blockers the queries use)"]
    for rel, condition in STRONG.items():
        for row in q(f"MATCH (n)-[l:{rel}]->() WHERE {condition} RETURN labels(n)[0] AS kind, l.match_strength AS strength, count(l) AS edges, count(DISTINCT n) AS nodes ORDER BY kind, strength"):
            lines.append(f"  {REGIME_OF[rel]} {row['kind']} {row['strength']}: nodes {row['nodes']}, edges {row['edges']}")
    return lines


def pin_queries(ref):
    if ref == "worktree":
        return "working tree"
    folder = Path(tempfile.mkdtemp(prefix="lv_queries_"))
    names = subprocess.run(["git", "-C", str(ROOT), "ls-tree", "--name-only", ref, "queries/"], check=True, capture_output=True, text=True).stdout.split()
    for name in names:
        (folder / Path(name).name).write_bytes(subprocess.run(["git", "-C", str(ROOT), "show", f"{ref}:{name}"], check=True, capture_output=True).stdout)
    sv.QUERIES = folder
    return subprocess.run(["git", "-C", str(ROOT), "rev-parse", "--short", ref], check=True, capture_output=True, text=True).stdout.strip()


def four_regimes():
    started = time.time()
    loaded = sv.regimes_loaded(DATABASE)
    out = [f"store: {DATABASE.name}", f"lists loaded: OFAC true, UK true, EU {str(loaded['eu']).lower()}, UN {str(loaded['un']).lower()}"]
    for scope in sv.SCOPES:
        scope_lines, combined = fr.summary(fr.all_rows(DATABASE, scope), scope)
        out += scope_lines
        if scope == "all-blockers":
            fr.tsv(combined, FOUR_TSV)
    out.append(f"seconds: {time.time() - started:.0f}")
    FOUR_COUNTS.write_text("\n".join(out) + "\n")
    keep = [line for line in FOUR_COUNTS.read_text().splitlines() if line.startswith("[") and ("blocked:" in line or "owned or controlled:" in line or "at least one regime" in line)]
    return ["Blocked under each regime (scripts/four_regimes.py on this store; full output results/lv_four_regime_counts.txt)"] + [f"  {line}" for line in keep]


def rank(blocker):
    if blocker.get("exact_id"):
        return 0
    if blocker["kind"] != "Person":
        return 1
    return 2 if blocker.get("dob_match") else 3


def basis(blocker):
    if blocker.get("exact_id"):
        return "registration number"
    if blocker["kind"] != "Person":
        return "company name"
    return "person name and birth month" if blocker.get("dob_match") else "person name only (lead)"


def example_lines():
    verdicts = list(csv.DictReader(FOUR_TSV.open(), delimiter="\t"))
    found = []
    for row in verdicts:
        for prefix in ("ofac", "uk", "eu"):
            if row[f"{prefix}_verdict"] in ("blocked", "owned or controlled"):
                result = q(sv.load_statement(QUERY_OF[prefix]), {"number": row["number"]})
                if not result:
                    continue
                for blocker in result[0]["blockers"]:
                    pct = blocker.get("lo_pct")
                    path = " -> ".join(blocker["paths"][0]) if blocker.get("paths") else ""
                    found.append((rank(blocker), prefix.upper(), row["number"], row["name"], blocker["name"], basis(blocker), pct, path))
    found.sort(key=lambda item: (item[0], item[1], -(item[6] or 0), item[2]))
    lines = ["Top examples (ordered: registration number, company name, person with birth month, person name lead)"]
    for _, regime, number, name, blocker, why, pct, path in found[:15]:
        lines.append(f"  {regime} | {number} {name} | blocker {blocker} ({why}) | {pct:.1f}% | {path}")
    lines.append(f"  example rows in total: {len(found)}; by basis: {json.dumps(Counter(item[5] for item in found), sort_keys=True)}")
    return lines


def uk_exact_lines():
    verdicts = [row for row in csv.DictReader(FOUR_TSV.open(), delimiter="\t") if row["uk_verdict"] == "owned or controlled"]
    lines = ["UK 'more than 50%' check on exact percentages (Latvian edges carry pct; the UK query reads integer bands)"]
    flipped = 0
    for row in verdicts:
        statement = ("MATCH (b)-[l:UK_LISTED_AS]->(:UKDesignated) WHERE " + STRONG["UK_LISTED_AS"] + " WITH DISTINCT b "
                     "MATCH p = (b)-[:OWNS*1..6]->(t:Company {number: $number}) "
                     "RETURN b.name AS blocker, sum(reduce(x = 1.0, r IN relationships(p) | x * r.pct / 100.0)) * 100 AS pct")
        best = max((r["pct"] for r in q(statement, {"number": row["number"]})), default=0)
        flipped += best <= 50
    lines.append(f"  UK verdicts: {len(verdicts)}; of which the exact holding is 50% or less: {flipped}")
    return lines


def declared_bo_lines():
    lines = ["Declared beneficial owners who match a list (BENEFICIAL_OWNER edges; Latvian BO means over 25% or control, so these are leads, not 50% verdicts)"]
    for rel, condition in STRONG.items():
        rows = q(f"MATCH (p:Person)-[l:{rel}]->(d) WHERE {condition} MATCH (p)-[:BENEFICIAL_OWNER]->(c:Company) "
                 "RETURN l.match_strength AS strength, count(DISTINCT c) AS companies, count(DISTINCT p) AS persons ORDER BY strength")
        for row in rows:
            lines.append(f"  {REGIME_OF[rel]} {row['strength']}: persons {row['persons']}, companies {row['companies']}")
    for row in q("MATCH (p:Person)-[l:LISTED_AS]->(d:Sanctioned) WHERE l.match_strength = 'dob_match' MATCH (p)-[:BENEFICIAL_OWNER]->(c:Company) "
                 "RETURN p.name AS person, p.birth_year AS year, d.name AS listed, d.programs AS programs, collect(c.number + ' ' + c.name) AS companies ORDER BY person"):
        lines.append(f"  OFAC dob_match: {row['person']} (born {row['year']}) = {row['listed']} [{row['programs']}]: {'; '.join(row['companies'])}")
    return lines


def merge_lines():
    uk = defaultdict(list)
    with UK_NAMES.open(newline="") as handle:
        for row in csv.DictReader(handle):
            if row["name"]:
                uk[match_name(row["name"])].append(row["number"])
    foreign = q("MATCH (f:Company)-[r:OWNS]->(c:Company) WHERE f.jurisdiction = 'foreign' RETURN f.number AS id, f.name AS name, count(c) AS owned, collect(c.number)[0] AS sample")
    matched = [(f, uk[match_name(f["name"])]) for f in foreign if match_name(f["name"]) in uk]
    unique = [(f, numbers) for f, numbers in matched if len(numbers) == 1]
    lines = ["Merge with the UK store",
             f"  foreign corporate owners of Latvian companies: {len(foreign)}",
             f"  whose normalised name equals a Companies House name (BasicCompanyData 2026-12-01): {len(matched)}; with exactly one UK company of that name: {len(unique)}",
             f"  Latvian companies owned by those uniquely matched UK companies: {sum(f['owned'] for f, _ in unique)}"]
    for f, numbers in sorted(unique, key=lambda item: -item[0]["owned"])[:8]:
        lines.append(f"    {f['name']} -> UK {numbers[0]}; owns {f['owned']} Latvian companies (e.g. {f['sample']})")
    lines.append(f"  company number collisions between stores: Latvian numbers are 11 digits, UK numbers 8 characters: "
                 f"{one('MATCH (c:Company) WHERE size(c.number) = 8 RETURN count(c) AS n')} Latvian-store numbers of length 8")
    return lines


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--queries-ref", default="HEAD", help="git ref for queries/, or 'worktree'")
    args = parser.parse_args()
    pinned = pin_queries(args.queries_ref)
    lines = ["command: RELATE_MAX_ROWS=0 /tmp/lmvenv/bin/python scripts/lv_counts.py", f"store: {DATABASE.relative_to(ROOT)}",
             f"queries: queries/ofac_50.cypher, queries/uk_owned_or_controlled.cypher, queries/eu_owned_or_controlled.cypher and their _all forms, unchanged, read from {pinned}", ""]
    for block in (store_lines, listing_lines, four_regimes, example_lines, uk_exact_lines, declared_bo_lines, merge_lines):
        lines += block() + [""]
    OUT.write_text("\n".join(lines))
    print("\n".join(lines))


if __name__ == "__main__":
    main()
