import argparse
import csv
import io
import re
import shutil
import sys
import time
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

import relate

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_sanctions import normalise, pad_number

ROOT = Path(__file__).resolve().parent.parent
GLEIF_DIR = ROOT / "data/work/gleif"
LEVEL1_ZIP = GLEIF_DIR / "20261202-1600-gleif-goldencopy-lei2-golden-copy.csv.zip"
LEVEL2_ZIP = GLEIF_DIR / "20261202-1600-gleif-goldencopy-rr-golden-copy.csv.zip"
LEVEL1_URL = "https://goldencopy.gleif.org/storage/golden-copy-files/2026/12/02/1308350/20261202-1600-gleif-goldencopy-lei2-golden-copy.csv.zip"
LEVEL2_URL = "https://goldencopy.gleif.org/storage/golden-copy-files/2026/12/02/1308395/20261202-1600-gleif-goldencopy-rr-golden-copy.csv.zip"
ENTITIES_CACHE = GLEIF_DIR / "entities.tsv"
RELATIONSHIPS_CACHE = GLEIF_DIR / "relationships.tsv"
LINKMAP = ROOT / "linkmap.rl"
GLEIF_STORE = ROOT / "data/work/gleif.rl"
OUTPUT = ROOT / "results/gleif_join.txt"
REGISTRY = ROOT / "data/work/company_names.csv"
SDN_CSV = ROOT / "data/raw/sdn.csv"
UK_CSV = ROOT / "data/raw/uk_sanctions/UK-Sanctions-List.csv"
OFAC_IDS = ROOT / "data/work/sanction_ids.csv"
UK_IDS = ROOT / "data/work/uk_sanction_ids.csv"
OFAC_NAMES = ROOT / "data/work/sanctions.csv"
UK_NAMES = ROOT / "data/work/uk_sanctions.csv"
COMPANIES_HOUSE = "RA000585"
PARENT_TYPES = {"IS_DIRECTLY_CONSOLIDATED_BY": "DIRECT_PARENT", "IS_ULTIMATELY_CONSOLIDATED_BY": "ULTIMATE_PARENT"}
LEI_IN_TEXT = re.compile(r"Legal Entity (?:Number|Identifier)[:\s]+([A-Z0-9]{20})")
ENTITY_FIELDS = ["lei", "name", "ra", "ra_entity_id", "jurisdiction", "country", "entity_status", "registration_status"]
CHAIN_DEPTH = 8
BATCH = 2000


def level2_rows():
    with zipfile.ZipFile(LEVEL2_ZIP) as archive:
        with archive.open(archive.namelist()[0]) as raw:
            yield from csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8"))


def level1_records():
    with zipfile.ZipFile(LEVEL1_ZIP) as archive:
        with archive.open(archive.namelist()[0]) as raw:
            pending = []
            quotes = 0
            for line in io.TextIOWrapper(raw, encoding="utf-8", newline=""):
                pending.append(line)
                quotes += line.count('"')
                if quotes % 2 == 0:
                    yield "".join(pending)
                    pending = []
                    quotes = 0


def extract():
    relationships = []
    parents = set()
    for row in level2_rows():
        kind = PARENT_TYPES.get(row["Relationship.RelationshipType"])
        if kind is None or row["Relationship.RelationshipStatus"] != "ACTIVE":
            continue
        if row["Relationship.StartNode.NodeIDType"] != "LEI" or row["Relationship.EndNode.NodeIDType"] != "LEI":
            continue
        child, parent = row["Relationship.StartNode.NodeID"], row["Relationship.EndNode.NodeID"]
        relationships.append((child, parent, kind, row["Registration.RegistrationStatus"]))
        parents.add(parent)
    records = level1_records()
    header = next(csv.reader([next(records)]))
    column = {name: header.index(name) for name in header}
    wanted = [column[name] for name in ("LEI", "Entity.LegalName", "Entity.RegistrationAuthority.RegistrationAuthorityID",
                                        "Entity.RegistrationAuthority.RegistrationAuthorityEntityID", "Entity.LegalJurisdiction",
                                        "Entity.LegalAddress.Country", "Entity.EntityStatus", "Registration.RegistrationStatus")]
    entities = []
    scanned = 0
    for record in records:
        scanned += 1
        if COMPANIES_HOUSE not in record and record[1:21] not in parents:
            continue
        fields = next(csv.reader([record]))
        values = [" ".join(fields[index].split()) for index in wanted]
        if values[2] == COMPANIES_HOUSE or values[0] in parents:
            entities.append(values)
    with ENTITIES_CACHE.open("w", newline="") as handle:
        writer = csv.writer(handle, delimiter="\t")
        writer.writerow(ENTITY_FIELDS)
        writer.writerows(entities)
    with RELATIONSHIPS_CACHE.open("w", newline="") as handle:
        writer = csv.writer(handle, delimiter="\t")
        writer.writerow(["child", "parent", "kind", "registration_status"])
        writer.writerows(relationships)
    print(f"level 1 records scanned {scanned}, kept {len(entities)}; level 2 parent links {len(relationships)}")


def company_number(ra, ra_entity_id):
    if ra != COMPANIES_HOUSE:
        return None
    value = re.sub(r"\s+", "", ra_entity_id).upper()
    return pad_number(value) if value else None


def read_tsv(path):
    with path.open(newline="") as handle:
        return list(csv.DictReader(handle, delimiter="\t"))


def batches(items, size=BATCH):
    for start in range(0, len(items), size):
        yield items[start:start + size]


def build_store(entities, relationships):
    if GLEIF_STORE.exists():
        if GLEIF_STORE.is_dir():
            shutil.rmtree(GLEIF_STORE)
        else:
            GLEIF_STORE.unlink()
    connection = relate.connect(str(GLEIF_STORE))
    cursor = connection.cursor()
    cursor.execute("CREATE INDEX FOR (e:LegalEntity) ON (e.lei)")
    cursor.execute("CREATE INDEX FOR (e:LegalEntity) ON (e.company_number)")
    nodes = [dict(row, normalised=normalise(row["name"], "entity"),
                  company_number=company_number(row["ra"], row["ra_entity_id"])) for row in entities]
    for chunk in batches(nodes, 5000):
        cursor.execute("UNWIND $rows AS r CREATE (:LegalEntity {lei: r.lei, name: r.name, normalised: r.normalised, ra: r.ra, "
                       "ra_entity_id: r.ra_entity_id, company_number: r.company_number, jurisdiction: r.jurisdiction, "
                       "country: r.country, entity_status: r.entity_status, registration_status: r.registration_status})",
                       {"rows": chunk})
    known = {row["lei"] for row in entities}
    for kind in PARENT_TYPES.values():
        links = [row for row in relationships if row["kind"] == kind and row["child"] in known and row["parent"] in known]
        for chunk in batches(links, 5000):
            cursor.execute(f"UNWIND $rows AS r MATCH (c:LegalEntity {{lei: r.child}}), (p:LegalEntity {{lei: r.parent}}) "
                           f"CREATE (c)-[:{kind} {{registration_status: r.registration_status}}]->(p)", {"rows": chunk})
    connection.commit()
    connection.close()


def query(cursor, statement, parameters=None):
    cursor.execute(statement, parameters or {})
    return cursor.fetchall()


def listed_leis():
    found = defaultdict(set)
    with SDN_CSV.open(newline="", encoding="utf-8", errors="replace") as handle:
        for row in csv.reader(handle, skipinitialspace=True):
            for lei in LEI_IN_TEXT.findall(" ".join(row)):
                found[lei].add(f"OFAC SDN {row[0].strip()}")
    with UK_CSV.open(newline="", encoding="utf-8-sig", errors="replace") as handle:
        rows = csv.reader(handle)
        next(rows)
        header = next(rows)
        unique_id = header.index("Unique ID")
        for row in rows:
            for lei in LEI_IN_TEXT.findall(" ".join(row)):
                found[lei].add(f"UK {row[unique_id]}")
    return found


def listed_numbers():
    found = defaultdict(set)
    for path, id_column, label in ((OFAC_IDS, "sdn_id", "OFAC SDN"), (UK_IDS, "uk_id", "UK")):
        with path.open(newline="") as handle:
            for row in csv.DictReader(handle):
                found[pad_number(row["number"])].add(f"{label} {row[id_column]}")
    return found


def listed_names():
    entries = defaultdict(set)
    per_list = defaultdict(lambda: defaultdict(set))
    primary = defaultdict(set)
    for path, id_column, label in ((OFAC_NAMES, "sdn_id", "OFAC SDN"), (UK_NAMES, "uk_id", "UK")):
        with path.open(newline="") as handle:
            for row in csv.DictReader(handle):
                if row["type"] != "entity" or not row["normalised_name"]:
                    continue
                entry = f"{label} {row[id_column]}"
                entries[row["normalised_name"]].add(entry)
                per_list[row["normalised_name"]][label].add(entry)
                if "ALIAS" not in row["source"]:
                    primary[row["normalised_name"]].add(entry)
    return entries, per_list, primary


def strong_name(normalised, per_list, primary):
    if len(normalised.split()) < 2:
        return False
    return any(len(ids) == 1 and ids & primary[normalised] for ids in per_list[normalised].values())


def psc_corporate_names(numbers):
    names = {}
    parts = sorted(p for p in (ROOT / "data/work").glob("psc_*.tsv") if p.stem.split("_")[1].isdigit())
    for part in parts:
        with part.open(newline="") as handle:
            for row in csv.DictReader(handle, delimiter="\t"):
                if row["kind"] == "C" and row["registration_number"].strip():
                    number = pad_number(row["registration_number"])
                    if number in numbers and row["name"].strip():
                        names.setdefault(number, set()).add(normalise(row["name"], "entity"))
    return names


def linkmap_companies(cursor, numbers):
    found = {}
    for chunk in batches(numbers):
        for row in query(cursor, "UNWIND $numbers AS n MATCH (c:Company {number: n}) "
                                 "RETURN c.number AS number, c.name AS name, c.external AS external, c.status AS status",
                         {"numbers": chunk}):
            found[row["number"]] = row
    return found


def linkmap_ancestors(cursor, numbers):
    ancestors = {}
    for chunk in batches(numbers, 500):
        for row in query(cursor, f"UNWIND $numbers AS n MATCH (c:Company {{number: n}}) "
                                 f"OPTIONAL MATCH (c)<-[:OWNS|CONTROLS*1..{CHAIN_DEPTH}]-(a:Company) "
                                 f"RETURN n AS number, collect(DISTINCT [a.number, a.name]) AS owners",
                         {"numbers": chunk}):
            ancestors[row["number"]] = [owner for owner in row["owners"] if owner and owner[0]]
    return ancestors


def linkmap_direct_owners(cursor, number):
    return query(cursor, "MATCH (c:Company {number: $n})<-[r:OWNS|CONTROLS]-(a) "
                         "RETURN labels(a)[0] AS kind, a.name AS name, a.number AS number, type(r) AS type, "
                         "r.shares_lo AS lo, r.shares_hi AS hi ORDER BY kind, name", {"n": number})


def linkmap_flags(cursor, number):
    return [row["type"] for row in query(cursor, "MATCH (c:Company {number: $n})-[:HAS_FLAG]->(f:Flag) RETURN f.type AS type",
                                         {"n": number})]


def parent_in_chain(parent, owners, psc_names):
    keys = {parent["company_number"], pad_number(re.sub(r"\s+", "", parent["ra_entity_id"]).upper()) if parent["ra_entity_id"] else None}
    keys.discard(None)
    for number, name in owners:
        if number in keys:
            return "number"
        names = set(psc_names.get(number, ()))
        if name:
            names.add(normalise(name, "entity"))
        if parent["normalised"] in names:
            return "name"
    return None


def gleif_side(cursor):
    uk = query(cursor, "MATCH (e:LegalEntity {ra: $ra}) RETURN e.lei AS lei, e.company_number AS number, e.name AS name, "
                       "e.entity_status AS entity_status, e.registration_status AS registration_status", {"ra": COMPANIES_HOUSE})
    links = query(cursor, "MATCH (c:LegalEntity {ra: $ra})-[r:DIRECT_PARENT|ULTIMATE_PARENT]->(p:LegalEntity) "
                          "RETURN c.lei AS child, type(r) AS kind, p.lei AS lei, p.name AS name, p.normalised AS normalised, "
                          "p.ra AS ra, p.ra_entity_id AS ra_entity_id, p.company_number AS company_number, "
                          "p.jurisdiction AS jurisdiction, p.country AS country", {"ra": COMPANIES_HOUSE})
    return uk, links


def sanctions_hits(parents, leis, numbers, entries, per_list, primary):
    hits = []
    for parent in parents:
        if parent["lei"] in leis:
            hits.append((parent, "lei", sorted(leis[parent["lei"]])))
        if parent["company_number"] and parent["company_number"] in numbers:
            hits.append((parent, "registration_number", sorted(numbers[parent["company_number"]])))
        if parent["normalised"] in entries:
            strength = "name_strong" if strong_name(parent["normalised"], per_list, primary) else "name_weak"
            hits.append((parent, strength, sorted(entries[parent["normalised"]])))
    return hits


def describe_owner(row):
    share = f"{row['lo']}-{row['hi']}%" if row["lo"] is not None else "control only"
    label = row["name"] or "(no name in store)"
    number = f" {row['number']}" if row["number"] else ""
    return f"{row['kind']} {label}{number}, {row['type']} {share}"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--rebuild", action="store_true")
    args = parser.parse_args()
    started = time.time()
    if args.rebuild or not ENTITIES_CACHE.exists():
        extract()
    if args.rebuild or not GLEIF_STORE.exists():
        build_store(read_tsv(ENTITIES_CACHE), read_tsv(RELATIONSHIPS_CACHE))
    gleif = relate.connect(str(GLEIF_STORE), read_only=True).cursor()
    store_counts = query(gleif, "MATCH (e:LegalEntity) WITH count(e) AS entities "
                                "OPTIONAL MATCH ()-[d:DIRECT_PARENT]->() WITH entities, count(d) AS direct "
                                "OPTIONAL MATCH ()-[u:ULTIMATE_PARENT]->() RETURN entities, direct, count(u) AS ultimate")[0]
    uk, links = gleif_side(gleif)
    linkmap = relate.connect(str(LINKMAP), read_only=True).cursor()
    numbers = sorted({row["number"] for row in uk if row["number"]})
    companies = linkmap_companies(linkmap, numbers)
    matched = [row for row in uk if row["number"] in companies]
    matched_leis = {row["lei"]: row for row in matched}
    parents_of = defaultdict(list)
    for link in links:
        if link["child"] in matched_leis:
            parents_of[link["child"]].append(link)
    with_direct = sum(any(l["kind"] == "DIRECT_PARENT" for l in ls) for ls in parents_of.values())
    with_ultimate = sum(any(l["kind"] == "ULTIMATE_PARENT" for l in ls) for ls in parents_of.values())
    child_numbers = sorted({matched_leis[lei]["number"] for lei in parents_of})
    ancestors = linkmap_ancestors(linkmap, child_numbers)
    psc_names = psc_corporate_names({number for owners in ancestors.values() for number, _ in owners})
    presence = Counter()
    absent_children = {}
    no_corporate_owner = 0
    for lei, child_links in parents_of.items():
        number = matched_leis[lei]["number"]
        owners = ancestors.get(number, [])
        if not owners:
            no_corporate_owner += 1
        missing = []
        for link in child_links:
            found = parent_in_chain(link, owners, psc_names)
            presence[(link["kind"], found or "absent")] += 1
            if found is None:
                missing.append(link)
        if missing:
            absent_children[lei] = missing
    absent_parents = {link["lei"]: link for missing in absent_children.values() for link in missing}
    all_parents = {link["lei"]: link for child_links in parents_of.values() for link in child_links}
    leis, listed, (entries, per_list, primary) = listed_leis(), listed_numbers(), listed_names()
    hits = sanctions_hits(sorted(all_parents.values(), key=lambda p: p["lei"]), leis, listed, entries, per_list, primary)
    hit_kinds = Counter(kind for _, kind, _ in hits)
    absent_hit_kinds = Counter(kind for parent, kind, _ in hits if parent["lei"] in absent_parents)
    lines = report_header(store_counts, uk, numbers, companies, matched, parents_of, with_direct, with_ultimate)
    lines += report_presence(presence, absent_children, absent_parents, no_corporate_owner, parents_of, matched_leis)
    lines += report_sanctions(all_parents, absent_parents, hits, hit_kinds, absent_hit_kinds, leis, parents_of)
    lines += report_examples(linkmap, absent_children, matched_leis, ancestors)
    lines.append("")
    lines.append(f"Run time: {time.time() - started:.0f} s")
    OUTPUT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


def registered_numbers():
    with REGISTRY.open(newline="") as handle:
        return {row["number"] for row in csv.DictReader(handle)}


def report_header(store_counts, uk, numbers, companies, matched, parents_of, with_direct, with_ultimate):
    external = sum(1 for row in matched if companies[row["number"]]["external"])
    in_registry = len(set(numbers) & registered_numbers())
    return [
        "GLEIF layer prototype: UK LEIs joined to the LinkMap PSC graph",
        "",
        f"Level 1 source: {LEVEL1_URL}",
        f"Level 2 source: {LEVEL2_URL}",
        "Publisher: GLEIF Golden Copy, publish date 2026-12-02 16:00 UTC, licence CC0 1.0 (https://www.gleif.org/en/about/open-data)",
        f"PSC graph: {LINKMAP.name}, opened read-only. GLEIF graph: {GLEIF_STORE.relative_to(ROOT)}",
        f"Parent links used: ACTIVE IS_DIRECTLY_CONSOLIDATED_BY and IS_ULTIMATELY_CONSOLIDATED_BY between two LEIs",
        "",
        f"GLEIF store: {store_counts['entities']} LegalEntity nodes, {store_counts['direct']} DIRECT_PARENT, "
        f"{store_counts['ultimate']} ULTIMATE_PARENT",
        f"LEI records with registration authority {COMPANIES_HOUSE} (Companies House): {len(uk)}",
        f"Distinct Companies House numbers among them: {len(numbers)}",
        f"   found in Companies House BasicCompanyData 2026-12-01 (live companies): {in_registry}",
        "   linkmap.rl holds only companies on a corporate PSC edge (owner or owned) or a list match (scripts/build_graph.py select), so most UK LEIs are not in it",
        "",
        f"1. UK LEIs matched to a Company node in linkmap.rl by company number: {len(matched)} LEIs, "
        f"{len({row['number'] for row in matched})} distinct numbers",
        f"   of which the company is only an owner or list match in the store (external=true): {external}",
        f"2. Of those, with a GLEIF parent (direct or ultimate): {len(parents_of)}",
        f"   with a direct parent: {with_direct}; with an ultimate parent: {with_ultimate}",
    ]


def report_presence(presence, absent_children, absent_parents, no_corporate_owner, parents_of, matched_leis):
    countries = Counter(parent["country"] or "?" for parent in absent_parents.values())
    foreign = sum(1 for parent in absent_parents.values() if parent["ra"] != COMPANIES_HOUSE)
    lines = [
        f"3. Of those, with at least one GLEIF parent that is not a corporate owner anywhere above the company "
        f"in the PSC graph (up to {CHAIN_DEPTH} hops, OWNS or CONTROLS): {len(absent_children)}",
        f"   companies with a GLEIF parent but no corporate owner at all in the PSC graph: {no_corporate_owner}",
        f"   distinct absent parent LEIs: {len(absent_parents)}; of these registered outside Companies House: {foreign}",
        "   absent parents by legal address country, top 10: "
        + ", ".join(f"{country} {count}" for country, count in countries.most_common(10)),
        "   parent links by kind and how the PSC graph holds the parent:",
    ]
    for (kind, found), count in sorted(presence.items()):
        lines.append(f"     {kind} {found}: {count}")
    lines.append("   A parent counts as present when an owner in the chain has the parent's Companies House number or "
                 "registration authority entity id, or the same normalised name as the parent.")
    return lines


def report_sanctions(all_parents, absent_parents, hits, hit_kinds, absent_hit_kinds, leis, parents_of):
    lines = [
        "",
        f"4. GLEIF parents of matched companies checked against OFAC SDN and the UK Sanctions List: {len(all_parents)} distinct parents",
        f"   LEIs quoted in list entries (Legal Entity Number): {len(leis)}",
        f"   exact LEI matches: {hit_kinds['lei']} (of absent parents: {absent_hit_kinds['lei']})",
        f"   exact Companies House registration-number matches: {hit_kinds['registration_number']} "
        f"(of absent parents: {absent_hit_kinds['registration_number']})",
        f"   exact normalised-name leads, strong under the repo rule: {hit_kinds['name_strong']} "
        f"(of absent parents: {absent_hit_kinds['name_strong']})",
        f"   exact normalised-name leads, weak: {hit_kinds['name_weak']} (of absent parents: {absent_hit_kinds['name_weak']})",
        "   Strong name rule as in scripts/ofac50.py, applied per list: one entry on that list for the name, a primary name "
        "rather than an alias only, 2 or more tokens. Name leads are leads, not matches.",
    ]
    children_by_parent = defaultdict(set)
    for child, child_links in parents_of.items():
        for link in child_links:
            children_by_parent[link["lei"]].add(child)
    for parent, kind, entries in hits:
        absent = "absent from PSC chain" if parent["lei"] in absent_parents else "present in PSC chain"
        lines.append(f"   {kind}: {parent['name']} ({parent['lei']}, {parent['country']}) -> {', '.join(entries)}; "
                     f"parent of {len(children_by_parent[parent['lei']])} matched UK companies; {absent}")
    return lines


def report_examples(linkmap, absent_children, matched_leis, ancestors):
    with_owners, without_owners = [], []
    for lei in sorted(absent_children, key=lambda lei: matched_leis[lei]["number"]):
        if matched_leis[lei]["entity_status"] != "ACTIVE":
            continue
        missing = absent_children[lei]
        if not any(link["ra"] != COMPANIES_HOUSE for link in missing):
            continue
        owners = linkmap_direct_owners(linkmap, matched_leis[lei]["number"])
        target = with_owners if owners else without_owners
        if len(target) < (3 if owners else 2):
            target.append((lei, owners))
        if len(with_owners) >= 3 and len(without_owners) >= 2:
            break
    lines = ["", "5. Example companies where GLEIF names a parent the PSC register does not"]
    for index, (lei, owners) in enumerate(with_owners + without_owners, 1):
        child = matched_leis[lei]
        lines.append(f"   {index}. {child['name']}, company {child['number']}, LEI {lei}")
        for link in sorted(absent_children[lei], key=lambda link: link["kind"]):
            lines.append(f"      GLEIF {link['kind']}: {link['name']} ({link['lei']}, {link['country']}, "
                         f"registration authority {link['ra'] or '?'} id {link['ra_entity_id'] or '?'})")
        if owners:
            for owner in owners:
                lines.append(f"      PSC register owner: {describe_owner(owner)}")
        else:
            lines.append("      PSC register: no owner in the store")
        flags = linkmap_flags(linkmap, child["number"])
        if flags:
            lines.append(f"      PSC register flags: {', '.join(sorted(flags))}")
    return lines


if __name__ == "__main__":
    main()
