import argparse
import csv
import shutil
import sys
import time
from collections import defaultdict
from pathlib import Path

import relate

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_sanctions import normalise, pad_number
from build_graph import person_normalised

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / "data/work"
REGISTRY = WORK / "company_names.csv"
COUNTS_PATH = ROOT / "results/regime_join_counts.txt"
REGIMES = {"eu": ("EUDesignated", "EU_LISTED_AS", "E"), "un": ("UNDesignated", "UN_LISTED_AS", "N")}
CIRCA_YEARS = 2
BATCH = 5000


def read(path):
    with path.open(newline="", encoding="utf-8") as handle:
        return list(csv.DictReader(handle))


def batches(items, size=BATCH):
    for start in range(0, len(items), size):
        yield items[start:start + size]


def load_registry():
    registry = {}
    with REGISTRY.open(newline="") as handle:
        for row in csv.DictReader(handle):
            registry[row["number"]] = (row["name"], row["status"])
    return registry


def list_index(prefix):
    index = {"entity": defaultdict(dict), "individual": defaultdict(dict)}
    for row in read(WORK / f"{prefix}_sanctions.csv"):
        is_alias = row["source"].endswith("ALIAS")
        known = index[row["type"]][row["normalised_name"]]
        known[row["list_id"]] = known.get(row["list_id"], True) and is_alias
    return index


def list_births(prefix):
    births = defaultdict(set)
    for row in read(WORK / f"{prefix}_births.csv"):
        births[row["list_id"]].add((int(row["birth_year"]), int(row["birth_month"])))
    return births


def person_strength(year, month, births):
    if not births or year is None:
        return "name_only"
    if month and (year, month) in births:
        return "dob_match"
    if all(abs(year - listed_year) > CIRCA_YEARS for listed_year, _ in births):
        return "dob_conflict"
    return "name_only"


def foreign_only(prefix):
    found = set()
    for row in read(WORK / f"{prefix}_designations.csv"):
        countries = [c for c in row["address_countries"].split("|") if c]
        if row["type"] == "entity" and countries and "GB" not in countries:
            found.add(row["list_id"])
    return found


def match_regime(prefix, companies, persons, registry, stats):
    index = list_index(prefix)
    foreign = foreign_only(prefix)
    births = list_births(prefix)
    exact = defaultdict(set)
    added = {}
    for row in read(WORK / f"{prefix}_sanction_ids.csv"):
        number = pad_number(row["number"])
        stats[f"{prefix}_numbers_parsed"] += 1
        if number in companies:
            exact[number].add(row["list_id"])
        elif number in registry:
            exact[number].add(row["list_id"])
            added[number] = registry[number]
        else:
            stats[f"{prefix}_numbers_not_in_companies_house"] += 1
    stats[f"{prefix}_companies_added_by_number"] = len(added)
    edges = []
    for number, ids in exact.items():
        for list_id in sorted(ids):
            edges.append({"kind": "C", "node": number, "list_id": list_id, "method": "registration-number", "normalised_name": "",
                          "confidence": "high", "candidates": 1, "alias_only": False, "exact_id": True, "match_strength": "registration_number", "country_conflict": False})
    for number, name in companies.items():
        normalised = normalise(name, "entity") if name else ""
        candidates = index["entity"].get(normalised)
        if not candidates:
            continue
        for list_id, alias_only in candidates.items():
            if list_id in exact.get(number, ()):
                continue
            edges.append({"kind": "C", "node": number, "list_id": list_id, "method": "exact-normalised-name", "normalised_name": normalised,
                          "confidence": "medium", "candidates": len(candidates), "alias_only": alias_only, "exact_id": False,
                          "match_strength": "name_only", "country_conflict": list_id in foreign})
    for key, (name, year, month) in persons.items():
        normalised = person_normalised(name or "")
        if len(normalised.split()) < 2:
            continue
        candidates = index["individual"].get(normalised)
        if not candidates:
            continue
        for list_id, alias_only in candidates.items():
            strength = person_strength(year, month, births.get(list_id))
            if strength == "dob_conflict":
                stats[f"{prefix}_person_edges_dropped_dob_conflict"] += 1
                continue
            edges.append({"kind": "P", "node": key, "list_id": list_id, "method": "name-only", "normalised_name": normalised,
                          "confidence": "low", "candidates": len(candidates), "alias_only": alias_only, "exact_id": False,
                          "match_strength": strength, "country_conflict": False})
    return edges, added


def strong(edge):
    return edge["exact_id"] or (not edge["country_conflict"] and edge["candidates"] == 1 and (not edge["alias_only"] or edge.get("match_strength") == "dob_match") and len(edge["normalised_name"].split()) >= 2)


def apply(cursor, prefix, edges, added):
    label, relationship, id_prefix = REGIMES[prefix]
    cursor.execute(f"MATCH (d:{label}) DETACH DELETE d")
    cursor.execute(f"MATCH (c:Company {{regime_added: '{prefix}'}}) WHERE NOT EXISTS {{ MATCH (c)--() }} DELETE c")
    designations = [dict(row, id=f"{id_prefix}{row['list_id']}") for row in read(WORK / f"{prefix}_designations.csv")]
    for chunk in batches(designations):
        cursor.execute(f"UNWIND $rows AS r CREATE (:{label} {{id: r.id, list_id: r.list_id, name: r.name, type: r.type, "
                       "programme: r.programme, listed_on: r.listed_on, un_id: r.un_id, address_countries: r.address_countries})", {"rows": chunk})
    cursor.execute(f"CREATE INDEX IF NOT EXISTS FOR (d:{label}) ON (d.list_id)")
    new_companies = [{"number": number, "name": name, "status": status} for number, (name, status) in sorted(added.items())]
    for chunk in batches(new_companies):
        cursor.execute("UNWIND $rows AS r MERGE (c:Company {number: r.number}) "
                       f"ON CREATE SET c.id = 'C' + r.number, c.name = r.name, c.external = false, c.status = r.status, c.regime_added = '{prefix}'",
                       {"rows": chunk})
    for kind, match in (("C", "(n:Company {number: r.node})"), ("P", "(n:Person {key: r.node})")):
        body = [edge for edge in edges if edge["kind"] == kind]
        for chunk in batches(body):
            cursor.execute(f"UNWIND $rows AS r MATCH {match} MATCH (d:{label} {{list_id: r.list_id}}) "
                           f"CREATE (n)-[:{relationship} {{method: r.method, normalised_name: r.normalised_name, confidence: r.confidence, "
                           "candidates: r.candidates, alias_only: r.alias_only, exact_id: r.exact_id, match_strength: r.match_strength, country_conflict: r.country_conflict}]->(d)",
                           {"rows": chunk})
    return len(designations)


def store_counts(cursor, prefix):
    label, relationship, _ = REGIMES[prefix]
    cursor.execute(f"MATCH (n)-[l:{relationship}]->(:{label}) RETURN labels(n)[0] AS kind, l.match_strength AS strength, "
                   "l.exact_id AS exact, l.country_conflict AS conflict, count(*) AS n ORDER BY kind, strength, exact, conflict")
    return cursor.fetchall()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, default=ROOT / "linkmap.rl")
    parser.add_argument("--target", type=Path, default=WORK / "linkmap_regimes.rl")
    parser.add_argument("--counts-file", type=Path, default=COUNTS_PATH)
    parser.add_argument("--regimes", default="eu", help="comma-separated: eu, un")
    args = parser.parse_args()
    started = time.time()
    if args.source.resolve() != args.target.resolve():
        shutil.copyfile(args.source, args.target)
    registry = load_registry()
    connection = relate.connect(str(args.target))
    cursor = connection.cursor()
    cursor.execute("MATCH (c:Company) RETURN c.number AS number, c.name AS name")
    companies = {row["number"]: row["name"] or "" for row in cursor.fetchall()}
    cursor.execute("MATCH (p:Person) RETURN p.key AS key, p.name AS name, p.birth_year AS year, p.birth_month AS month")
    persons = {row["key"]: (row["name"], row["year"], row["month"]) for row in cursor.fetchall()}
    stats = defaultdict(int)
    lines = [f"source store: {args.source.name}", f"target store: {args.target.relative_to(ROOT) if args.target.is_relative_to(ROOT) else args.target}",
             f"companies read: {len(companies)}", f"persons read: {len(persons)}"]
    wanted = [prefix for prefix in args.regimes.split(",") if prefix]
    for prefix in REGIMES:
        if prefix not in wanted:
            cursor.execute(f"MATCH (d:{REGIMES[prefix][0]}) DETACH DELETE d")
            connection.commit()
            lines.append(f"{prefix}: not loaded (--regimes {args.regimes})")
            continue
        edges, added = match_regime(prefix, companies, persons, registry, stats)
        nodes = apply(cursor, prefix, edges, added)
        connection.commit()
        label, relationship, _ = REGIMES[prefix]
        lines.append(f"{prefix}: {label} nodes {nodes}; {relationship} edges {len(edges)}; strong edges (blockers) {sum(strong(e) for e in edges)}")
        for key in sorted(k for k in stats if k.startswith(prefix + "_")):
            lines.append(f"    {key}={stats[key]}")
        for row in store_counts(cursor, prefix):
            lines.append(f"    store {relationship} from {row['kind']} match_strength={row['strength']} exact_id={row['exact']} country_conflict={row['conflict']}: {row['n']}")
    connection.close()
    lines.append(f"seconds: {time.time() - started:.0f}")
    args.counts_file.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
