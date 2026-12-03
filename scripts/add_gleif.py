import argparse
import csv
import shutil
import time
from collections import Counter, defaultdict
from pathlib import Path

import relate

import gleif_join as gj
from build_sanctions import normalise

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / "data/work"
COUNTS_PATH = ROOT / "results/gleif_layer_counts.txt"
KINDS = {"DIRECT_PARENT": "direct", "ULTIMATE_PARENT": "ultimate"}
LIST_NAME_FILES = (("OFAC", WORK / "sanctions.csv", "sdn_id"), ("UK", WORK / "uk_sanctions.csv", "uk_id"),
                   ("EU", WORK / "eu_sanctions.csv", "list_id"), ("UN", WORK / "un_sanctions.csv", "list_id"))


def listed_entity_names():
    found = defaultdict(set)
    for label, path, column in LIST_NAME_FILES:
        with path.open(newline="", encoding="utf-8") as handle:
            for row in csv.DictReader(handle):
                if row["type"] == "entity" and row["normalised_name"] and "ALIAS" not in row["source"] and len(row["normalised_name"].split()) >= 2:
                    found[row["normalised_name"]].add(f"{label} {row[column]}")
    return found


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, default=ROOT / "linkmap.rl")
    parser.add_argument("--target", type=Path, default=WORK / "linkmap_gleif.rl")
    parser.add_argument("--counts-file", type=Path, default=COUNTS_PATH)
    args = parser.parse_args()
    started = time.time()
    if not gj.ENTITIES_CACHE.exists():
        gj.extract()
    entities = {row["lei"]: dict(row, normalised=normalise(row["name"], "entity"),
                                 company_number=gj.company_number(row["ra"], row["ra_entity_id"]))
                for row in gj.read_tsv(gj.ENTITIES_CACHE)}
    relationships = gj.read_tsv(gj.RELATIONSHIPS_CACHE)
    if args.source.resolve() != args.target.resolve():
        shutil.copyfile(args.source, args.target)
    connection = relate.connect(str(args.target))
    cursor = connection.cursor()
    cursor.execute("MATCH (e:LegalEntity) DETACH DELETE e")
    connection.commit()
    uk = [e for e in entities.values() if e["ra"] == gj.COMPANIES_HOUSE and e["company_number"]]
    companies = gj.linkmap_companies(cursor, sorted({e["company_number"] for e in uk}))
    matched = {e["lei"]: e for e in uk if e["company_number"] in companies}
    links = [r for r in relationships if r["child"] in matched and r["parent"] in entities]
    parents_of = defaultdict(list)
    for link in links:
        parents_of[link["child"]].append(dict(entities[link["parent"]], kind=link["kind"], registration_status=link["registration_status"]))
    child_numbers = sorted({matched[lei]["company_number"] for lei in parents_of})
    ancestors = gj.linkmap_ancestors(cursor, child_numbers)
    psc_names = gj.psc_corporate_names({number for owners in ancestors.values() for number, _ in owners})
    edges = []
    presence = Counter()
    absent_children = set()
    for child, parents in parents_of.items():
        owners = ancestors.get(matched[child]["company_number"], [])
        for parent in parents:
            found = gj.parent_in_chain(parent, owners, psc_names) or "absent"
            presence[(KINDS[parent["kind"]], found)] += 1
            if found == "absent":
                absent_children.add(child)
            edges.append({"parent": parent["lei"], "child": child, "kind": KINDS[parent["kind"]],
                          "registration_status": parent["registration_status"], "in_psc_chain": found})
    parent_leis = {edge["parent"] for edge in edges}
    node_leis = sorted(set(parents_of) | parent_leis)
    nodes = [{key: entities[lei][key] or "" for key in ("lei", "name", "ra", "ra_entity_id", "jurisdiction", "country", "entity_status", "registration_status")}
             | {"company_number": entities[lei]["company_number"] or ""} for lei in node_leis]
    for chunk in gj.batches(nodes, 5000):
        cursor.execute("UNWIND $rows AS r CREATE (:LegalEntity {lei: r.lei, name: r.name, ra: r.ra, ra_entity_id: r.ra_entity_id, "
                       "jurisdiction: r.jurisdiction, country: r.country, entity_status: r.entity_status, "
                       "registration_status: r.registration_status, company_number: r.company_number})", {"rows": chunk})
    cursor.execute("CREATE INDEX IF NOT EXISTS FOR (e:LegalEntity) ON (e.lei)")
    identified = [{"lei": lei, "number": entities[lei]["company_number"]} for lei in node_leis
                  if entities[lei]["company_number"] in companies]
    for chunk in gj.batches(identified, 5000):
        cursor.execute("UNWIND $rows AS r MATCH (c:Company {number: r.number}) MATCH (e:LegalEntity {lei: r.lei}) "
                       "CREATE (c)-[:HAS_LEI]->(e)", {"rows": chunk})
    for chunk in gj.batches(edges, 5000):
        cursor.execute("UNWIND $rows AS r MATCH (p:LegalEntity {lei: r.parent}) MATCH (c:LegalEntity {lei: r.child}) "
                       "CREATE (p)-[:CONSOLIDATES {kind: r.kind, registration_status: r.registration_status, in_psc_chain: r.in_psc_chain}]->(c)",
                       {"rows": chunk})
    connection.commit()
    cursor.execute("MATCH (e:LegalEntity) WITH count(e) AS entities OPTIONAL MATCH ()-[h:HAS_LEI]->() WITH entities, count(h) AS has_lei "
                   "OPTIONAL MATCH ()-[c:CONSOLIDATES]->() RETURN entities, has_lei, count(c) AS consolidates")
    stored = cursor.fetchall()[0]
    absent_parents = {edge["parent"] for edge in edges if edge["in_psc_chain"] == "absent"}
    foreign_absent = sum(entities[lei]["ra"] != gj.COMPANIES_HOUSE for lei in absent_parents)
    countries = Counter(entities[lei]["country"] or "?" for lei in absent_parents)
    listed = listed_entity_names()
    hits = sorted((entities[lei]["name"], lei, ", ".join(sorted(listed[entities[lei]["normalised"]])), "absent" if lei in absent_parents else "present")
                  for lei in parent_leis if entities[lei]["normalised"] in listed)
    connection.close()
    lines = [
        "GLEIF layer in the store: UK companies, their LEIs and the parents GLEIF declares for them",
        f"Level 1 source: {gj.LEVEL1_URL}",
        f"Level 2 source: {gj.LEVEL2_URL}",
        "Publisher: GLEIF Golden Copy, publish date 2026-12-02 16:00 UTC, licence CC0 1.0 (https://www.gleif.org/en/about/open-data)",
        f"source store: {args.source.name}; target store: {args.target.name}",
        "Only UK LEIs with a GLEIF parent, and those parents, are loaded. Model: (:Company)-[:HAS_LEI]->(:LegalEntity); (parent:LegalEntity)-[:CONSOLIDATES {kind, in_psc_chain}]->(child:LegalEntity). "
        "Accounting consolidation, no percentage: a control path, never multiplied into a share and never used by the OFAC, UK, EU or UN tests.",
        f"LegalEntity nodes: {stored['entities']}; HAS_LEI edges: {stored['has_lei']}; CONSOLIDATES edges: {stored['consolidates']}",
        f"UK LEIs (registration authority {gj.COMPANIES_HOUSE}) matched to a Company node by number: {len(matched)}",
        f"matched UK LEIs with a GLEIF parent: {len(parents_of)}",
        f"matched UK LEIs with at least one GLEIF parent absent from their PSC chain (8 hops, OWNS or CONTROLS): {len(absent_children)}",
        f"distinct absent parents: {len(absent_parents)}; registered outside Companies House: {foreign_absent}",
        "absent parents by legal address country, top 10: " + ", ".join(f"{c} {n}" for c, n in countries.most_common(10)),
        "CONSOLIDATES edges by kind and PSC presence:",
    ]
    lines += [f"    {kind} {found}: {count}" for (kind, found), count in sorted(presence.items())]
    lines.append(f"GLEIF parents whose normalised legal name equals a primary entity name of 2 or more tokens on OFAC, UK, EU or UN (leads, not matches): {len(hits)}")
    lines += [f"    {name} ({lei}) -> {entries}; {where} in PSC chain" for name, lei, entries, where in hits]
    lines.append(f"seconds: {time.time() - started:.0f}")
    args.counts_file.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
