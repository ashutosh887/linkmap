import argparse
import csv
import glob
import json
import os
import re
import shutil
import subprocess
import sys
import time
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_sanctions import normalise
from placeholder_numbers import is_placeholder, owner_key
import transfers
import person_matching

ROOT = Path(__file__).resolve().parent.parent
CSV_DIR = ROOT / "data" / "work" / "csv"
DATABASE = ROOT / "linkmap.rl"
COUNTS_FILE = ROOT / "results" / "graph_counts.txt"
JOIN_COUNTS_FILE = ROOT / "results" / "sanctions_join_counts.txt"
FLAG_COUNTS_FILE = ROOT / "results" / "psc_flags_counts.txt"
RELATE = os.environ.get("RELATE", str(Path.home() / ".local" / "bin" / "relate"))

NODE_FILES = {
    "Company": "companies.csv",
    "Person": "persons.csv",
    "Sanctioned": "sanctioned.csv",
    "UKDesignated": "ukdesignated.csv",
    "Flag": "flags.csv",
}

INDEX_STATEMENTS = (
    "CREATE INDEX FOR (c:Company) ON (c.number)",
    "CREATE INDEX FOR (p:Person) ON (p.key)",
    "CREATE INDEX FOR (f:Flag) ON (f.type)",
)


def use_work_dir(work):
    global WORK, NAMES_FILE, OWNER_COUNTRIES_FILE, SANCTIONS_FILE, SANCTION_IDS_FILE, UK_NAMES_FILE, UK_IDS_FILE, UK_DESIGNATIONS_FILE, EU_NAMES_FILE, EU_BIRTHS_FILE
    WORK = Path(work)
    NAMES_FILE = WORK / "company_names.csv"
    OWNER_COUNTRIES_FILE = WORK / "owner_countries.tsv"
    SANCTIONS_FILE = WORK / "sanctions.csv"
    SANCTION_IDS_FILE = WORK / "sanction_ids.csv"
    UK_NAMES_FILE = WORK / "uk_sanctions.csv"
    UK_IDS_FILE = WORK / "uk_sanction_ids.csv"
    UK_DESIGNATIONS_FILE = WORK / "uk_designations.csv"
    EU_NAMES_FILE = WORK / "eu_sanctions.csv"
    EU_BIRTHS_FILE = WORK / "eu_births.csv"


use_work_dir(ROOT / "data" / "work")
STATEMENT_DIR = None
KNOWN_NUMBERS = set()

FLAG_CATEGORIES = {
    "no-individual-or-entity-with-signficant-control": "no-registrable-person",
    "no-individual-or-entity-with-signficant-control-partnership": "no-registrable-person",
    "steps-to-find-psc-not-yet-completed": "steps-not-completed",
    "steps-to-find-psc-not-yet-completed-partnership": "steps-not-completed",
    "super-secure-person-with-significant-control": "super-secure",
    "super-secure-beneficial-owner": "super-secure",
    "psc-exists-but-not-identified": "psc-unresolved",
    "psc-exists-but-not-identified-partnership": "psc-unresolved",
    "psc-details-not-confirmed": "psc-unresolved",
    "psc-details-not-confirmed-partnership": "psc-unresolved",
    "psc-contacted-but-no-response": "psc-unresolved",
    "psc-contacted-but-no-response-partnership": "psc-unresolved",
    "psc-has-failed-to-confirm-changed-details": "psc-unresolved",
    "restrictions-notice-issued-to-psc": "psc-unresolved",
    "awaiting-confirmation-from-psc": "psc-unresolved",
}
OVERSEAS_ENTITY_STATEMENTS = {
    "all-beneficial-owners-identified", "nobody-has-become-or-ceased-to-be-a-beneficial-owner",
    "somebody-has-become-or-ceased-to-be-a-beneficial-owner", "no-beneficial-owner-identified",
    "at-least-one-beneficial-owner-unidentified",
    "at-least-one-beneficial-owner-unidentified-and-information-not-provided-for-at-least-one-beneficial-owner",
    "information-not-provided-for-at-least-one-beneficial-owner", "change-beneficial-owner-relevant-period",
}
FLAG_DESCRIPTIONS = {
    "no-individual-or-entity-with-signficant-control": "Company states it has no registrable person with significant control",
    "no-individual-or-entity-with-signficant-control-partnership": "Partnership states it has no registrable person with significant control",
    "steps-to-find-psc-not-yet-completed": "Company states the steps to find its registrable person are not yet completed",
    "steps-to-find-psc-not-yet-completed-partnership": "Partnership states the steps to find its registrable person are not yet completed",
    "super-secure-person-with-significant-control": "A registrable person is held as super-secure and is hidden from the public register",
    "super-secure-beneficial-owner": "A beneficial owner is held as super-secure and is hidden from the public register",
    "psc-exists-but-not-identified": "A registrable person exists but has not been identified",
    "psc-exists-but-not-identified-partnership": "A registrable person of the partnership exists but has not been identified",
    "psc-details-not-confirmed": "The registrable person's details are not confirmed",
    "psc-details-not-confirmed-partnership": "The partnership's registrable person details are not confirmed",
    "psc-contacted-but-no-response": "The registrable person was contacted and has not responded",
    "psc-contacted-but-no-response-partnership": "The partnership's registrable person was contacted and has not responded",
    "psc-has-failed-to-confirm-changed-details": "The registrable person has failed to confirm changed details",
    "restrictions-notice-issued-to-psc": "A restrictions notice was issued to the registrable person",
    "awaiting-confirmation-from-psc": "Awaiting confirmation from the registrable person",
}

HONORIFICS = re.compile(r"^(mr|mrs|ms|miss|dr|prof|sir|lord|lady|dame|mx|rev)\b\.?\s+")
EDGE_FIELDS = [
    "shares_lo:int", "shares_hi:int", "voting_lo:int", "voting_hi:int",
    "appoints:int", "influence:int", "notified_on",
]
EDGE_SOURCE = ["shares_lo", "shares_hi", "voting_lo", "voting_hi", "appoints", "influence", "notified_on"]


REGISTER_PREFIXES = frozenset((
    "AC", "CE", "CS", "FC", "FE", "GE", "GS", "IC", "IP", "LP", "NC", "NF", "NI", "NL", "NO", "NP", "OC", "OE",
    "PC", "R", "RC", "RS", "SA", "SC", "SE", "SF", "SG", "SI", "SL", "SO", "SP", "SR", "SZ", "ZC",
))
PREFIXED_NUMBER = re.compile(r"^([A-Z]{1,2})(\d+)$")


def pad_number(raw):
    value = raw.strip().upper()
    if value.isdigit():
        return value.zfill(8)
    found = PREFIXED_NUMBER.match(value)
    if found and found[1] in REGISTER_PREFIXES and len(value) < 8:
        return found[1] + found[2].zfill(8 - len(found[1]))
    return value


def person_key(name, year, month):
    text = re.sub(r"[^a-z0-9 ]", " ", name.casefold())
    text = HONORIFICS.sub("", " ".join(text.split()))
    return f"{' '.join(text.split())}|{year}|{month}"


def person_normalised(name):
    text = HONORIFICS.sub("", " ".join(name.casefold().split()))
    return normalise(text, "entity")


def load_owner_countries():
    if not OWNER_COUNTRIES_FILE.exists():
        sys.exit(f"missing {OWNER_COUNTRIES_FILE}; run scripts/extract_owner_countries.py")
    with open(OWNER_COUNTRIES_FILE, newline="") as handle:
        return {(pad_number(row["company_number"]), row["name"], row["registration_number"]): row["country"]
                for row in csv.DictReader(handle, delimiter="\t")}


def owner_number(row, known, countries):
    number = pad_number(row["registration_number"])
    if number in known or not is_placeholder(number):
        return number
    country = countries.get((pad_number(row["company_number"]), row["name"], row["registration_number"]), "")
    return owner_key(number, row["name"], country)


def load_company_names():
    if not NAMES_FILE.exists():
        sys.exit(f"missing {NAMES_FILE}; run scripts/fetch_company_names.sh")
    registry = {}
    with open(NAMES_FILE, newline="") as handle:
        for row in csv.DictReader(handle):
            registry[row["number"]] = (row["name"], row["status"])
    return registry


def load_index(path, id_column, alias_source):
    primary = {}
    index = {"entity": defaultdict(dict), "individual": defaultdict(dict)}
    with open(path, newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            is_alias = row["source"] == alias_source
            if not is_alias:
                primary.setdefault(row[id_column], row["name"])
            known = index[row["type"]][row["normalised_name"]]
            known[row[id_column]] = known.get(row[id_column], True) and is_alias
    return primary, index


def load_sanctions():
    primary = {}
    with open(SANCTIONS_FILE, newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            if row["source"] != "OFAC_SDN_ALIAS":
                primary[row["sdn_id"]] = (row["name"], row["type"], row["programs"])
    _, index = load_index(SANCTIONS_FILE, "sdn_id", "OFAC_SDN_ALIAS")
    return primary, index


def load_uk_designations():
    with open(UK_DESIGNATIONS_FILE, newline="", encoding="utf-8") as handle:
        return {row["uk_id"]: row for row in csv.DictReader(handle)}


def load_id_pairs(path, id_column):
    with open(path, newline="", encoding="utf-8") as handle:
        return [(row[id_column], pad_number(row["number"])) for row in csv.DictReader(handle)]


def verified_exact_ids(pairs, registry, companies, stats, prefix):
    exact = defaultdict(list)
    for list_id, number in pairs:
        if number in registry or number in companies:
            exact[number].append(list_id)
        else:
            stats[f"{prefix}_numbers_not_in_companies_house"] += 1
    stats[f"{prefix}_numbers_parsed"] = len(pairs)
    stats[f"{prefix}_numbers_verified_in_companies_house"] = sum(len(ids) for ids in exact.values())
    stats[f"{prefix}_verified_numbers_already_in_store"] = sum(number in companies for number in exact)
    stats[f"{prefix}_verified_numbers_added_as_companies"] = sum(number not in companies for number in exact)
    return exact


def join_names(companies, persons, index, exact, stats, prefix, person_label):
    person_name_counts = defaultdict(int)
    person_normalised_names = {}
    for key, (name, _, _) in persons.items():
        normalised = person_normalised(name)
        person_normalised_names[key] = normalised
        person_name_counts[normalised] += 1
    company_edges = []
    for number, name in companies.items():
        normalised = normalise(name, "entity") if name else ""
        candidates = index["entity"].get(normalised)
        if not candidates:
            continue
        stats[f"{prefix}company_nodes_matched"] += 1
        stats[f"{prefix}company_edges"] += len(candidates)
        stats[f"{prefix}company_ambiguous_nodes"] += len(candidates) > 1
        stats[f"{prefix}company_single_token_names"] += len(normalised.split()) == 1
        for list_id, alias_only in candidates.items():
            if list_id in exact.get(number, ()):
                continue
            company_edges.append((f"C{number}", f"{person_label}{list_id}", "exact-normalised-name", normalised,
                                  "medium", len(candidates), str(alias_only).lower(), "false"))
    person_edges = []
    for key in persons:
        normalised = person_normalised_names[key]
        if len(normalised.split()) < 2:
            stats[f"{prefix}person_skipped_single_token"] += 1
            continue
        candidates = index["individual"].get(normalised)
        if not candidates:
            continue
        stats[f"{prefix}person_nodes_matched"] += 1
        stats[f"{prefix}person_edges"] += len(candidates)
        stats[f"{prefix}person_ambiguous_nodes"] += len(candidates) > 1
        stats[f"{prefix}person_common_name_nodes"] += person_name_counts[normalised] > 1
        for list_id, alias_only in candidates.items():
            person_edges.append((f"P{key}", f"{person_label}{list_id}", "name-only", normalised,
                                 "low", len(candidates), str(alias_only).lower(), "false"))
    return company_edges, person_edges


def exact_edges(exact, display_names, node_prefix):
    edges = []
    for number in sorted(exact):
        for list_id in sorted(exact[number]):
            normalised = normalise(display_names[list_id], "entity")
            edges.append((f"C{number}", f"{node_prefix}{list_id}", "registration-number", normalised,
                          "high", 1, "false", "true"))
    return edges


def add_exact_companies(companies, exact_maps):
    for exact in exact_maps:
        for number in exact:
            companies.setdefault(number, "")


def read_statement_rows():
    directory = STATEMENT_DIR if STATEMENT_DIR and any(STATEMENT_DIR.glob("psc_stm_*.csv")) else WORK
    for path in sorted(directory.glob("psc_stm_*.csv")):
        with open(path, newline="") as handle:
            yield from csv.reader(handle)


EXEMPTION_TYPE = re.compile(r'"exemption_type": "([^"]+)"')


def exemption_flags(detail):
    try:
        exemptions = json.loads(detail).values()
    except json.JSONDecodeError:
        for exemption_type in dict.fromkeys(EXEMPTION_TYPE.findall(detail)):
            yield exemption_type, "", ""
        return
    for exemption in exemptions:
        items = exemption.get("items") or [{}]
        latest = max(items, key=lambda item: item.get("exempt_from", ""))
        yield exemption.get("exemption_type", ""), latest.get("exempt_from", ""), latest.get("exempt_to", "")


def collect_flags(companies):
    register = defaultdict(lambda: [0, set()])
    store = []
    for kind, number, detail, state, notified_on, _ in read_statement_rows():
        if state != "current":
            continue
        number = pad_number(number)
        if kind == "exemptions":
            found = list(exemption_flags(detail))
        elif kind == "statement":
            found = [(detail, notified_on, "")]
        else:
            found = [(kind, "", "")]
        for flag_type, since, until in found:
            register[flag_type][0] += 1
            register[flag_type][1].add(number)
            if number in companies:
                store.append((number, flag_type, since, until))
    store.sort()
    return register, store


def flag_category(flag_type):
    if flag_type in FLAG_CATEGORIES:
        return FLAG_CATEGORIES[flag_type]
    if flag_type in OVERSEAS_ENTITY_STATEMENTS:
        return "overseas-entity-statement"
    return "exemption"


def rows(parts):
    for part in parts:
        with open(part, newline="") as handle:
            yield from csv.DictReader(handle, delimiter="\t")


def relationship_type(row):
    return "OWNS" if row["shares_lo"] else "CONTROLS"


def load_eu_individual_dobs():
    dobs = defaultdict(list)
    if not EU_BIRTHS_FILE.exists():
        return dobs
    with open(EU_BIRTHS_FILE, newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            if not row["birth_year"].isdigit():
                continue
            year = int(row["birth_year"])
            if row["birth_month"].isdigit():
                month = person_matching.month_index(year, int(row["birth_month"]))
                dobs[row["list_id"]].append((month, month, 1))
            else:
                dobs[row["list_id"]].append((person_matching.month_index(year, 1), person_matching.month_index(year, 12), 0))
    return dobs


def listed_individual_names():
    names = defaultdict(list)
    sources = ((SANCTIONS_FILE, "sdn_id", person_matching.load_sdn_individual_dobs()),
               (UK_NAMES_FILE, "uk_id", person_matching.load_uk_individual_dobs()),
               (EU_NAMES_FILE, "list_id", load_eu_individual_dobs()))
    for path, id_column, dobs in sources:
        if not path.exists():
            continue
        with open(path, newline="", encoding="utf-8") as handle:
            for row in csv.DictReader(handle):
                if row["type"] == "individual":
                    names[row["normalised_name"]].append(dobs.get(row[id_column], []))
    return names


def outer_tokens(normalised):
    tokens = normalised.split()
    return (tokens[0], tokens[-1]) if len(tokens) >= 2 else None


def by_outer_tokens(names):
    index = defaultdict(list)
    for name in names:
        if len(name.split()) > 2:
            index[outer_tokens(name)].append(name)
    return index


def could_be_listed(names, outer, name, year, month):
    normalised = person_normalised(name)
    if len(normalised.split()) < 2:
        return False
    dated = year.isdigit() and month.isdigit()
    born = person_matching.month_index(int(year), int(month)) if dated else None
    if normalised in names and (not dated or any(not dobs or any(first <= born <= last for first, last, _ in dobs) for dobs in names[normalised])):
        return True
    longer = [listed for listed in outer.get(outer_tokens(normalised), ()) if set(normalised.split()) < set(listed.split())]
    return dated and any(precise and first <= born <= last for listed in longer for dobs in names[listed] for first, last, precise in dobs)


def listed_name_holdings(parts):
    names = listed_individual_names()
    outer = by_outer_tokens(names)
    return {pad_number(row["company_number"]) for row in rows(parts)
            if row["kind"] == "I" and could_be_listed(names, outer, row["name"], row["birth_year"], row["birth_month"])}


def select(parts, max_companies, registry, countries, held=()):
    global KNOWN_NUMBERS
    registered = set()
    corporate_rows = []
    for row in rows(parts):
        owned = pad_number(row["company_number"])
        registered.add(owned)
        if row["kind"] == "C" and row["registration_number"].strip():
            corporate_rows.append((owned, row))
    KNOWN_NUMBERS = registered | set(registry)
    corporate_edges = [(owned, owner_number(row, KNOWN_NUMBERS, countries), row) for owned, row in corporate_rows]
    corporate_edges.sort(key=lambda edge: (edge[0], edge[1]))
    companies = {}
    chosen = []
    for owned, owner, row in corporate_edges:
        if owned == owner:
            continue
        new = {number for number in (owned, owner) if number not in companies}
        if max_companies and len(companies) + len(new) > max_companies:
            continue
        for number in sorted(new):
            companies[number] = ""
        if row["name"] and not companies[owner]:
            companies[owner] = row["name"]
        chosen.append((owned, owner, row))
    for number in sorted(held):
        if not max_companies or len(companies) < max_companies:
            companies.setdefault(number, "")
    return registered, companies, chosen


def write_graph(parts, registered, companies, corporate_edges, registry, stats, csv_dir):
    csv_dir.mkdir(parents=True, exist_ok=True)
    for stale in csv_dir.glob("*.csv"):
        stale.unlink()
    ofac_pairs = load_id_pairs(SANCTION_IDS_FILE, "sdn_id")
    uk_pairs = load_id_pairs(UK_IDS_FILE, "uk_id")
    ofac_exact = verified_exact_ids(ofac_pairs, registry, companies, stats, "ofac")
    uk_exact = verified_exact_ids(uk_pairs, registry, companies, stats, "uk")
    add_exact_companies(companies, (ofac_exact, uk_exact))
    persons = {}
    person_edges = {"OWNS": [], "CONTROLS": []}
    for row in rows(parts):
        if row["kind"] != "I":
            continue
        company = pad_number(row["company_number"])
        if company not in companies or not row["name"].strip():
            continue
        key = person_key(row["name"], row["birth_year"], row["birth_month"])
        persons.setdefault(key, (row["name"], row["birth_year"], row["birth_month"]))
        person_edges[relationship_type(row)].append((key, company, row))

    def write(name, header, body):
        path = csv_dir / name
        with open(path, "w", newline="") as sink:
            writer = csv.writer(sink)
            writer.writerow(header)
            writer.writerows(body)
        return path

    for number in companies:
        if number in registry:
            companies[number] = registry[number][0] or companies[number]
    stats["companies_named_from_registry"] = sum(1 for number in companies if number in registry)
    stats["companies_unnamed"] = sum(1 for name in companies.values() if not name)
    write("companies.csv", ["id:ID(Entity)", "number:string", "name", "external:boolean", "status"],
          [(f"C{number}", number, name, "false" if number in registry else "true",
            registry[number][1] if number in registry else "") for number, name in companies.items()])
    write("persons.csv", ["id:ID(Entity)", "key", "name", "birth_year:int", "birth_month:int"],
          [(f"P{key}", key, *value) for key, value in persons.items()])

    primary, index = load_sanctions()
    write("sanctioned.csv", ["id:ID(Entity)", "sdn_id:string", "name", "type", "programs"],
          [(f"S{sdn_id}", sdn_id, *value) for sdn_id, value in primary.items()])
    uk_designations = load_uk_designations()
    _, uk_index = load_index(UK_NAMES_FILE, "uk_id", "UK_ALIAS")
    write("ukdesignated.csv", ["id:ID(Entity)", "uk_id:string", "name", "type", "regime", "designation_source", "sanctions_imposed"],
          [(f"U{uk_id}", uk_id, row["name"], row["type"], row["regime"], row["designation_source"], row["sanctions_imposed"])
           for uk_id, row in uk_designations.items()])
    ofac_names = {sdn_id: value[0] for sdn_id, value in primary.items()}
    uk_names = {uk_id: row["name"] for uk_id, row in uk_designations.items()}
    ofac_company, ofac_person = join_names(companies, persons, index, ofac_exact, stats, "", "S")
    uk_company, uk_person = join_names(companies, persons, uk_index, uk_exact, stats, "uk_", "U")
    stats["ofac_exact_id_edges"] = sum(len(ids) for ids in ofac_exact.values())
    stats["uk_exact_id_edges"] = sum(len(ids) for ids in uk_exact.values())
    ofac_company = exact_edges(ofac_exact, ofac_names, "S") + ofac_company
    uk_company = exact_edges(uk_exact, uk_names, "U") + uk_company
    listed_header = [":START_ID(Entity)", ":END_ID(Entity)", "method", "normalised_name",
                     "confidence", "candidates:int", "alias_only:boolean", "exact_id:boolean"]
    files = {"OWNS": [], "CONTROLS": [], "LISTED_AS": [], "UK_LISTED_AS": [], "HAS_FLAG": []}
    for kind, edges in (("LISTED_AS", (("company", ofac_company), ("person", ofac_person))),
                        ("UK_LISTED_AS", (("company", uk_company), ("person", uk_person)))):
        for label, body in edges:
            if body:
                files[kind].append(write(f"{kind.lower()}_{label}.csv", listed_header, sorted(body)))
    register_flags, store_flags = collect_flags(companies)
    flag_types = sorted(register_flags)
    write("flags.csv", ["id:ID(Entity)", "type", "category", "description"],
          [(f"F{flag_type}", flag_type, flag_category(flag_type),
            FLAG_DESCRIPTIONS.get(flag_type, flag_type.replace("-", " "))) for flag_type in flag_types])
    files["HAS_FLAG"].append(write("has_flag.csv", [":START_ID(Entity)", ":END_ID(Entity)", "since", "until"],
                                   [(f"C{number}", f"F{flag_type}", since, until) for number, flag_type, since, until in store_flags]))
    for kind in ("OWNS", "CONTROLS"):
        company_rows = [(f"C{owner}", f"C{owned}", *[row[f] for f in EDGE_SOURCE])
                        for owned, owner, row in corporate_edges if relationship_type(row) == kind]
        person_rows = [(f"P{key}", f"C{company}", *[row[f] for f in EDGE_SOURCE])
                       for key, company, row in person_edges[kind]]
        for label, body in (("company", company_rows), ("person", person_rows)):
            if body:
                header = [":START_ID(Entity)", ":END_ID(Entity)", *EDGE_FIELDS]
                files[kind].append(write(f"{kind.lower()}_{label}.csv", header, body))
    return files, {flag_type: (records, len(numbers)) for flag_type, (records, numbers) in register_flags.items()}


def run_import(files, database, csv_dir):
    if database.exists():
        shutil.rmtree(database) if database.is_dir() else database.unlink()
    command = [RELATE, "import", "--database", str(database)]
    for label, name in NODE_FILES.items():
        command += ["--nodes", f"{label}={csv_dir / name}"]
    for kind, paths in files.items():
        if paths:
            command += ["--relationships", f"{kind}={','.join(str(p) for p in paths)}"]
    print(" ".join(command))
    subprocess.run(command, check=True)
    for statement in (*INDEX_STATEMENTS, (ROOT / "scripts" / "create_indexes.cypher").read_text()):
        subprocess.run([RELATE, "--database", str(database), statement], check=True)


def query(database, statement):
    result = subprocess.run(
        [RELATE, "--database", str(database), "--read-only", "--csv", "--noheader", statement],
        check=True, capture_output=True, text=True)
    return [[cell.strip('"') for cell in line.split(",")] for line in result.stdout.strip().splitlines() if line]


def database_bytes(database):
    if database.is_file():
        return database.stat().st_size
    return sum(p.stat().st_size for p in database.rglob("*") if p.is_file())


STRONG_NAME = "l.candidates = 1 AND (NOT l.alias_only OR l.match_strength = 'dob_match') AND NOT coalesce(l.name_lead, false) AND size(split(l.normalised_name, ' ')) >= 2"


def listing_counts(database, relationship):
    lines = []
    for label in ("Company", "Person"):
        match = f"MATCH (n:{label})-[l:{relationship}]->()"
        for name, condition in (("exact_id", "l.exact_id"),
                                ("strong_name", f"NOT l.exact_id AND {STRONG_NAME}"),
                                ("weak_name", f"NOT l.exact_id AND NOT ({STRONG_NAME})")):
            nodes, edges = query(database, f"{match} WHERE {condition} RETURN count(DISTINCT n), count(l)")[0]
            lines.append(f"{relationship} {label} {name}: nodes {nodes}, edges {edges}")
    return lines


def flag_report(database, register_counts):
    lines = []
    store_total = query(database, "MATCH (c:Company) RETURN count(*)")[0][0]
    flagged = query(database, "MATCH (c:Company)-[:HAS_FLAG]->(:Flag) RETURN count(DISTINCT c), count(*)")[0]
    lines.append(f"companies in store: {store_total}")
    lines.append(f"companies in store with at least one current flag: {flagged[0]}")
    lines.append(f"HAS_FLAG edges: {flagged[1]}")
    lines.append("per type: type | category | register current records | register companies | store companies")
    per_type = {row[0]: row[1] for row in query(
        database, "MATCH (c:Company)-[:HAS_FLAG]->(f:Flag) RETURN f.type, count(DISTINCT c) ORDER BY f.type")}
    categories = {row[0]: row[1] for row in query(database, "MATCH (f:Flag) RETURN f.type, f.category")}
    for flag_type in sorted(register_counts):
        records, companies = register_counts[flag_type]
        lines.append(f"{flag_type} | {categories.get(flag_type, '')} | {records} | {companies} | {per_type.get(flag_type, 0)}")
    lines.append("per category: category | store companies")
    for category, count in query(
            database, "MATCH (c:Company)-[:HAS_FLAG]->(f:Flag) RETURN f.category, count(DISTINCT c) ORDER BY f.category"):
        lines.append(f"{category} | {count}")
    return lines


def report(database, parts, max_companies, stats, seconds, counts_file, register_counts):
    lines = [f"parts: {len(parts)}", f"max_companies: {max_companies or 'none'}"]
    for label, count in query(database, "MATCH (n) RETURN labels(n)[0] AS label, count(*) AS n ORDER BY label"):
        lines.append(f"nodes {label}: {count}")
    lines.append("nodes Company external=true: " + query(
        database, "MATCH (c:Company) WHERE c.external RETURN count(*)")[0][0])
    for kind, count in query(database, "MATCH ()-[r]->() RETURN type(r) AS type, count(*) AS n ORDER BY type"):
        lines.append(f"relationships {kind}: {count}")
    chain = query(
        database,
        "MATCH (p:Person)-[a:OWNS]->(c:Company)-[b:OWNS]->(d:Company) "
        "RETURN p.name, c.number, d.number, a.shares_lo, a.shares_hi, b.shares_lo, b.shares_hi LIMIT 1")
    lines.append(f"chain Person-OWNS->Company-OWNS->Company sample: {chain[0] if chain else 'none'}")
    lines.append("chain paths: " + query(
        database, "MATCH (p:Person)-[:OWNS]->(c:Company)-[:OWNS]->(d:Company) RETURN count(*)")[0][0])
    lines.append("nodes Company with null name: " + query(
        database, "MATCH (c:Company) WHERE c.name IS NULL RETURN count(*)")[0][0])
    lines.append(f"{database.name} bytes: {database_bytes(database)}")
    lines.append(f"rebuild seconds: {seconds:.0f}")
    join_lines = [f"{key}: {value}" for key, value in sorted(stats.items())]
    join_lines += listing_counts(database, "LISTED_AS") + listing_counts(database, "UK_LISTED_AS")
    for kind, count in query(database, "MATCH ()-[r:LISTED_AS]->() RETURN type(r), count(*)"):
        join_lines.append(f"store LISTED_AS edges: {count}")
    for kind, count in query(database, "MATCH ()-[r:UK_LISTED_AS]->() RETURN type(r), count(*)"):
        join_lines.append(f"store UK_LISTED_AS edges: {count}")
    join_lines.append("store Sanctioned nodes: " + query(database, "MATCH (s:Sanctioned) RETURN count(*)")[0][0])
    join_lines.append("store UKDesignated nodes: " + query(database, "MATCH (s:UKDesignated) RETURN count(*)")[0][0])
    JOIN_COUNTS_FILE.write_text("\n".join(join_lines) + "\n")
    print("\n".join(join_lines))
    flag_lines = flag_report(database, register_counts)
    FLAG_COUNTS_FILE.write_text("\n".join(flag_lines) + "\n")
    print("\n".join(flag_lines))
    text = "\n".join(lines) + "\n"
    counts_file.parent.mkdir(exist_ok=True)
    counts_file.write_text(text)
    print(text, end="")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--max-companies", type=int, default=0)
    parser.add_argument("--parts", nargs="*")
    parser.add_argument("--database", type=Path, default=DATABASE)
    parser.add_argument("--csv-dir", type=Path, default=CSV_DIR)
    parser.add_argument("--counts-file", type=Path, default=COUNTS_FILE)
    parser.add_argument("--ceased-scope", choices=transfers.SCOPES, default=transfers.DEFAULT_SCOPE)
    args = parser.parse_args()
    parts = args.parts or sorted(str(p) for p in WORK.glob("psc_*.tsv") if p.stem.split("_")[1].isdigit())
    if not parts:
        sys.exit("no psc_N.tsv parts found")
    global STATEMENT_DIR
    STATEMENT_DIR = Path(parts[0]).resolve().parent
    started = time.time()
    registry = load_company_names()
    countries = load_owner_countries()
    held = listed_name_holdings(parts)
    registered, companies, corporate_edges = select(parts, args.max_companies, registry, countries, held)
    stats = defaultdict(int)
    stats["companies_held_by_a_listed_name"] = len(held)
    corporate = {number for owned, owner, _ in corporate_edges for number in (owned, owner)}
    stats["companies_held_by_a_listed_name_outside_corporate_graph"] = len(held - corporate)
    files, register_counts = write_graph(parts, registered, companies, corporate_edges, registry, stats, args.csv_dir)
    transfers.extend_graph(sys.modules[__name__], files, args.csv_dir, WORK, args.ceased_scope)
    run_import(files, args.database, args.csv_dir)
    person_matching.apply(args.database, args.csv_dir, WORK, person_normalised)
    report(args.database, parts, args.max_companies, stats, time.time() - started, args.counts_file, register_counts)


if __name__ == "__main__":
    main()
