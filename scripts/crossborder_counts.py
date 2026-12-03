import csv
import json
import re
import sys
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import crossborder_common as cb
import lv_counts as lc
import four_regimes as fr
import sanctions_verdicts as sv

ROOT = cb.ROOT


def use_store(code):
    lc.DATABASE = cb.WORK / f"linkmap-{code}.rl"
    lc.FOUR_COUNTS = ROOT / f"results/{code}_four_regime_counts.txt"
    lc.FOUR_TSV = ROOT / f"results/{code}_four_regime_verdicts.tsv"


def store_lines(iso2, label):
    one = lc.one
    lines = ["Store"]
    lines.append(f"  companies (all Company nodes): {one('MATCH (c:Company) RETURN count(c) AS n')}")
    lines.append(f"  {label}-registered companies: {lc.q('MATCH (c:Company) WHERE c.jurisdiction = $j RETURN count(c) AS n', {'j': iso2})[0]['n']}")
    foreign = one("MATCH (c:Company) WHERE c.jurisdiction = 'foreign' RETURN count(c) AS n")
    coded = one("MATCH (c:Company) WHERE c.jurisdiction = 'foreign' AND c.foreign_id <> '' RETURN count(c) AS n")
    lines.append(f"  foreign corporate owners (no {label} number): {foreign}")
    lines.append(f"  foreign corporate owners with a foreign registration code: {coded}")
    lines.append(f"  persons: {one('MATCH (p:Person) RETURN count(p) AS n')}")
    lines.append(f"  OWNS edges: {one('MATCH ()-[r:OWNS]->() RETURN count(r) AS n')}; from persons {one('MATCH (:Person)-[r:OWNS]->() RETURN count(r) AS n')}; from companies {one('MATCH (:Company)-[r:OWNS]->() RETURN count(r) AS n')}")
    lines.append(f"  companies with at least one shareholder: {one('MATCH ()-[:OWNS]->(c:Company) RETURN count(DISTINCT c) AS n')}")
    lines.append(f"  companies with a corporate shareholder: {one('MATCH (:Company)-[:OWNS]->(c:Company) RETURN count(DISTINCT c) AS n')}")
    foreign_owned = one("MATCH (f:Company)-[:OWNS]->(c:Company) WHERE f.jurisdiction = 'foreign' RETURN count(DISTINCT c) AS n")
    lines.append(f"  companies with a foreign corporate shareholder: {foreign_owned}")
    lines.append(f"  two-hop chains Person-OWNS->Company-OWNS->Company: {one('MATCH (:Person)-[:OWNS]->(:Company)-[:OWNS]->(:Company) RETURN count(*) AS n')}")
    lines.append(f"  BENEFICIAL_OWNER edges (declared, no percentage): {one('MATCH ()-[r:BENEFICIAL_OWNER]->() RETURN count(r) AS n')}")
    rows = lc.q("MATCH (f:Company)-[:OWNS]->(:Company) WHERE f.jurisdiction = 'foreign' RETURN f.country AS country, count(DISTINCT f) AS owners ORDER BY owners DESC LIMIT 12")
    lines.append("  foreign corporate owners by country (top 12): " + ", ".join(f"{r['country'] or '?'} {r['owners']}" for r in rows))
    return lines


def four_regimes():
    loaded = sv.regimes_loaded(lc.DATABASE)
    out = [f"store: {lc.DATABASE.name}", f"lists loaded: OFAC true, UK true, EU {str(loaded['eu']).lower()}, UN {str(loaded['un']).lower()}"]
    for scope in sv.SCOPES:
        scope_lines, combined = fr.summary(fr.all_rows(lc.DATABASE, scope), scope)
        out += scope_lines
        if scope == "all-blockers":
            fr.tsv(combined, lc.FOUR_TSV)
    lc.FOUR_COUNTS.write_text("\n".join(out) + "\n")
    keep = [line for line in out if line.startswith("[") and ("blocked:" in line or "owned or controlled:" in line or "at least one regime" in line)]
    return [f"Blocked under each regime (scripts/four_regimes.py functions on this store; full output results/{lc.FOUR_COUNTS.name})"] + [f"  {line}" for line in keep]


def unregistered_list_lines(country_name, number_pattern, registered):
    found = []
    pattern = re.compile(rf"(?<![\dA-Z])({number_pattern}) \({re.escape(country_name)}\)")
    with cb.SDN.open(newline="", encoding="utf-8", errors="replace") as handle:
        for row in csv.reader(handle, skipinitialspace=True):
            if len(row) > 11:
                found += [(row[0], row[1], number) for number in pattern.findall(row[11])]
    present = {row["number"] for row in lc.q("MATCH (c:Company) WHERE c.number IN $numbers RETURN c.number AS number", {"numbers": [n for _, _, n in found]})}
    lines = [f"OFAC entries quoting a {country_name} registration number: {len(found)}; present in this store (current register or a shareholder row): {len(present)}"]
    for sdn, name, number in found:
        lines.append(f"  {sdn} {name} {number}: {'in store' if number in present else 'not in the current register or the shareholder file'}{'' if number in registered else ' (not in the current register)'}")
    return lines


def relabel(block, label):
    return lambda: [line.replace("Latvian", label) for line in block()]


def run(code, iso2, label, country_name, number_pattern, registered, out, extra=()):
    use_store(code)
    pinned = lc.pin_queries("HEAD")
    lines = [f"command: python3 scripts/{code}_counts.py", f"store: {lc.DATABASE.relative_to(ROOT)}",
             f"queries: queries/ofac_50.cypher, queries/uk_owned_or_controlled.cypher, queries/eu_owned_or_controlled.cypher and their _all forms, unchanged, read from {pinned}", ""]
    for block in (lambda: store_lines(iso2, label), lc.listing_lines, four_regimes, lc.example_lines, relabel(lc.uk_exact_lines, label), relabel(lc.declared_bo_lines, label),
                  lambda: unregistered_list_lines(country_name, number_pattern, registered), *extra):
        lines += block() + [""]
    out.write_text("\n".join(lines))
    print("\n".join(lines))
