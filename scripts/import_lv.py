import argparse
import csv
import hashlib
import json
import math
import re
import shutil
import subprocess
import sys
import time
import unicodedata
import urllib.request
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_sanctions import normalise
from build_graph import person_key, person_normalised, RELATE, INDEX_STATEMENTS
from add_regimes import person_strength

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data/raw/lv"
WORK = ROOT / "data/work"
CSV_DIR = WORK / "csv_lv"
DATABASE = WORK / "linkmap-lv.rl"
COUNTS = ROOT / "results/lv_import_counts.txt"
SDN = ROOT / "data/raw/sdn.csv"
OFAC_ADD = ROOT / "data/raw/add.csv"
UK_XML = ROOT / "data/raw/uk_sanctions/UK-Sanctions-List.xml"
EU_XML = ROOT / "data/raw/eu_sanctions/eu_fsf.xml"
EU_NS = "{http://eu.europa.ec/fpi/fsd/export}"
CKAN = "https://data.gov.lv/dati/api/3/action/package_show?id="
FILES = {
    "members.csv": ("members", "Dati par sabiedrību ar ierobežotu atbildību dalībniekiem"),
    "beneficial_owners.csv": ("patiesie-labuma-guveji", "Patiesie labuma guvēji"),
    "register.csv": ("uz", "Uzņēmumu reģistra atvērtie dati"),
}
LVL_TO_EUR = 1 / 0.702804
LV_NUMBER = re.compile(r"(?<!\d)([45]\d{10})(?!\d)")
LV_FORMS = ("SABIEDRIBA AR IEROBEZOTU ATBILDIBU", "AKCIJU SABIEDRIBA", "SIA", "AS", "AAS", "IK")
FOREIGN_FORMS = {"LLC", "OOO", "LIMITED", "LTD", "INC", "GMBH", "JSC", "CO", "CORP", "PLC", "LLP", "SA", "AO", "PAO", "ZAO", "OAO", "TOO", "FZE", "FZCO", "BV", "AG", "DMCC"}
MONTHS = {m: i for i, m in enumerate(("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"), 1)}
OFAC_DOB = re.compile(r"DOB (?:(?:\d{1,2} )?([A-Z][a-z]{2}) )?(\d{4})")
REGIMES = (
    ("ofac", "Sanctioned", "LISTED_AS", "S", "sdn_id"),
    ("uk", "UKDesignated", "UK_LISTED_AS", "U", "uk_id"),
    ("eu", "EUDesignated", "EU_LISTED_AS", "E", "list_id"),
)


def fetch():
    RAW.mkdir(parents=True, exist_ok=True)
    provenance = {}
    for name, (package, resource_name) in FILES.items():
        with urllib.request.urlopen(urllib.request.Request(CKAN + package, headers={"User-Agent": "linkmap"}), timeout=60) as response:
            result = json.load(response)["result"]
        resource = next(r for r in result["resources"] if r["name"] == resource_name)
        path = RAW / name
        if not path.exists() or path.stat().st_size != resource.get("size"):
            with urllib.request.urlopen(urllib.request.Request(resource["url"], headers={"User-Agent": "linkmap"}), timeout=1800) as response:
                path.write_bytes(response.read())
        provenance[name] = {"url": resource["url"], "licence": result["license_id"], "modified": resource.get("last_modified"),
                            "bytes": path.stat().st_size, "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}
    return provenance


def read_lv(name):
    with (RAW / name).open(newline="", encoding="utf-8-sig") as handle:
        yield from csv.DictReader(handle, delimiter=";")


def fold(text):
    return "".join(c for c in unicodedata.normalize("NFKD", text) if not unicodedata.combining(c))


def match_name(name):
    text = " " + fold(normalise(name, "entity")) + " "
    for form in LV_FORMS:
        if text.strip() != form:
            text = text.replace(f" {form} ", " ")
    return " ".join(text.split())


def birth_from_code(code):
    if not re.match(r"^\d{6}-", code or "") or code.startswith("32"):
        return None, None
    day, month, yy = int(code[:2]), int(code[2:4]), int(code[4:6])
    if not 1 <= month <= 12 or not 1 <= day <= 31:
        return None, None
    return (1900 + yy, month) if yy > 26 else (None, month)


def foreign_number(name):
    return "LVX" + hashlib.sha1(match_name(name).encode()).hexdigest()[:10].upper()


def load_register():
    registry = {}
    for row in read_lv("register.csv"):
        core = row["name_in_quotes"] or row["name"]
        status = "terminated" if row["terminated"] else "active"
        registry[row["regcode"]] = {"name": row["name"], "core": core, "status": status, "type": row["type"]}
    return registry


def build_ownership(registry, stats):
    members = defaultdict(list)
    for row in read_lv("members.csv"):
        members[row["at_legal_entity_registration_number"]].append(row)
    companies = {}
    persons = {}
    owns = []
    bo_names = {}
    for row in read_lv("beneficial_owners.csv"):
        bo_names[(row["legal_entity_registration_number"], row["latvian_identity_number_masked"])] = f"{row['forename']} {row['surname']}".strip()

    def company(number, name="", external=False, jurisdiction="LV"):
        if number not in companies:
            entry = registry.get(number)
            companies[number] = {"name": entry["name"] if entry else name, "core": entry["core"] if entry else name,
                                 "status": entry["status"] if entry else "", "external": external or entry is None,
                                 "jurisdiction": jurisdiction}
        return number

    def person(name, code, nationality="", residence=""):
        year, month = birth_from_code(code)
        key = person_key(name, year or "", month or "") + (f"|{code[:6]}" if code and year else "")
        persons.setdefault(key, {"name": name, "year": year, "month": month, "nationality": nationality, "residence": residence})
        return key

    for owned, rows in members.items():
        if registry.get(owned, {}).get("status") == "terminated":
            stats["member_rows_of_terminated_companies_skipped"] += len(rows)
            continue
        currencies = {r["share_currency"] for r in rows}
        def value(r):
            shares = float(r["number_of_shares"] or 0)
            if len(currencies) == 1:
                return shares * float(r["share_nominal_value"] or 0)
            return shares * float(r["share_nominal_value"] or 0) * (LVL_TO_EUR if r["share_currency"] == "LVL" else 1)
        total = sum(value(r) for r in rows)
        if total <= 0:
            stats["companies_with_zero_capital_skipped"] += 1
            continue
        company(owned)
        held = defaultdict(float)
        since = {}
        for r in rows:
            kind = r["entity_type"]
            if kind == "NATURAL_PERSON":
                code = r["latvian_identity_number_masked"]
                raw = " ".join(r["name"].split())
                name = bo_names.get((owned, code)) or (" ".join(raw.split()[1:] + raw.split()[:1]) if code else raw)
                stats["person_names_from_bo_file"] += (owned, code) in bo_names
                owner = ("P", person(name, code))
            elif kind == "LEGAL_ENTITY" and r["legal_entity_registration_number"]:
                owner = ("C", company(r["legal_entity_registration_number"], r["name"]))
            elif kind in ("FOREIGN_ENTITY", "LEGAL_ENTITY"):
                owner = ("C", company(foreign_number(r["name"]), r["name"], True, "foreign"))
            else:
                stats[f"member_rows_skipped_{kind.lower()}"] += 1
                continue
            if owner == ("C", owned):
                continue
            held[owner] += value(r)
            since[owner] = r["date_from"]
        for (kind, owner), amount in held.items():
            pct = 100.0 * amount / total
            owns.append((kind, owner, owned, round(pct, 4), math.floor(pct + 1e-9), math.ceil(pct - 1e-9), since[(kind, owner)]))
    bo_edges = []
    for row in read_lv("beneficial_owners.csv"):
        number = row["legal_entity_registration_number"]
        if registry.get(number, {}).get("status") == "terminated":
            stats["bo_rows_of_terminated_companies_skipped"] += 1
            continue
        company(number)
        key = person(f"{row['forename']} {row['surname']}".strip(), row["latvian_identity_number_masked"], row["nationality"], row["residence"])
        bo_edges.append((key, number, row["registered_on"]))
    return companies, persons, owns, bo_edges


def list_ids(registry):
    found = defaultdict(set)
    with SDN.open(newline="", encoding="utf-8", errors="replace") as handle:
        for row in csv.reader(handle, skipinitialspace=True):
            if len(row) > 11:
                for number in re.findall(r"(\d{11}) \(Latvia\)", row[11]):
                    found["ofac"].add((row[0].strip(), number))
    for designation in ET.parse(UK_XML).getroot().iter("Designation"):
        text = " ".join(designation.itertext())
        if "Latvia" in text:
            uid = (designation.findtext("UniqueID") or "").strip()
            for number in LV_NUMBER.findall(text):
                found["uk"].add((uid, number))
    for entry in ET.parse(EU_XML).getroot().findall(f"{EU_NS}sanctionEntity"):
        list_id = entry.get("euReferenceNumber") or f"EU-LOGICAL-{entry.get('logicalId')}"
        for ident in entry.findall(f"{EU_NS}identification"):
            if ident.get("countryIso2Code") == "LV":
                for number in LV_NUMBER.findall((ident.get("number") or "").replace(" ", "")):
                    found["eu"].add((list_id, number))
    return {prefix: {(i, n) for i, n in pairs if n in registry} for prefix, pairs in found.items()}, \
           {prefix: len(pairs) for prefix, pairs in found.items()}


def ofac_births():
    births = defaultdict(set)
    with SDN.open(newline="", encoding="utf-8", errors="replace") as handle:
        for row in csv.reader(handle, skipinitialspace=True):
            if len(row) > 11:
                for month, year in OFAC_DOB.findall(row[11]):
                    births[row[0].strip()].add((int(year), MONTHS.get(month, 0)))
    return births


def read_work(name):
    with (WORK / name).open(newline="", encoding="utf-8") as handle:
        return list(csv.DictReader(handle))


def list_index(prefix, id_column):
    name_file = {"ofac": "sanctions.csv", "uk": "uk_sanctions.csv", "eu": "eu_sanctions.csv"}[prefix]
    index = {"entity": defaultdict(dict), "individual": defaultdict(dict)}
    for row in read_work(name_file):
        is_alias = row["source"].endswith("ALIAS")
        key = match_name(row["name"]) if row["type"] == "entity" else fold(row["normalised_name"])
        if not key:
            continue
        known = index[row["type"]][key]
        known[row[id_column]] = known.get(row[id_column], True) and is_alias
    return index


def list_countries(prefix):
    countries = defaultdict(set)
    if prefix == "ofac":
        with OFAC_ADD.open(newline="", encoding="utf-8", errors="replace") as handle:
            for row in csv.reader(handle, skipinitialspace=True):
                if len(row) > 4 and row[4].strip() not in ("", "-0-"):
                    countries[row[0].strip()].add("LV" if row[4].strip() == "Latvia" else row[4].strip())
    elif prefix == "uk":
        for designation in ET.parse(UK_XML).getroot().iter("Designation"):
            uid = (designation.findtext("UniqueID") or "").strip()
            for node in designation.iter("AddressCountry"):
                text = (node.text or "").strip()
                if text:
                    countries[uid].add("LV" if text == "Latvia" else text)
    else:
        for row in read_work("eu_designations.csv"):
            countries[row["list_id"]].update(c for c in row["address_countries"].split("|") if c)
    return countries


def list_entity_names(prefix, id_column):
    name_file = {"ofac": "sanctions.csv", "uk": "uk_sanctions.csv", "eu": "eu_sanctions.csv"}[prefix]
    names = defaultdict(set)
    for row in read_work(name_file):
        if row["type"] == "entity":
            names[(row[id_column], match_name(row["name"]))].add(row["name"])
    return names


def foreign_form(raw_names):
    return all(set(re.sub(r"[^\w\s]", " ", fold(n).upper()).split()) & FOREIGN_FORMS for n in raw_names)


def match(prefix, id_column, companies, persons, exact, births, stats):
    index = list_index(prefix, id_column)
    countries = list_countries(prefix)
    raw_names = list_entity_names(prefix, id_column)
    edges = []
    exact_by_number = defaultdict(set)
    for list_id, number in exact:
        exact_by_number[number].add(list_id)
        edges.append((f"C{number}", list_id, "registration-number", "", "high", 1, False, True, "registration_number", False))
    for number, entry in companies.items():
        keys = {match_name(entry["core"]), match_name(entry["name"])} - {""}
        for key in keys:
            candidates = index["entity"].get(key)
            if not candidates:
                continue
            for list_id, alias_only in candidates.items():
                if list_id in exact_by_number.get(number, ()):
                    continue
                if entry["jurisdiction"] == "LV":
                    known = countries.get(list_id, set())
                    if known and "LV" not in known:
                        stats[f"{prefix}_lv_company_name_edges_dropped_list_address_outside_latvia"] += 1
                        continue
                    if not known and foreign_form(raw_names.get((list_id, key), set())):
                        stats[f"{prefix}_lv_company_name_edges_dropped_foreign_legal_form"] += 1
                        continue
                edges.append((f"C{number}", list_id, "exact-normalised-name", key, "medium", len(candidates), alias_only, False,
                              "name_only", False))
            break
    for key, entry in persons.items():
        normalised = fold(person_normalised(entry["name"]))
        tokens = normalised.split()
        if len(tokens) < 2:
            continue
        for variant in dict.fromkeys((normalised, " ".join(tokens[1:] + tokens[:1]), " ".join(tokens[-1:] + tokens[:-1]))):
            candidates = index["individual"].get(variant)
            if not candidates:
                continue
            for list_id, alias_only in candidates.items():
                strength = person_strength(entry["year"], entry["month"], births.get(list_id))
                if strength == "dob_conflict":
                    stats[f"{prefix}_person_edges_dropped_dob_conflict"] += 1
                    continue
                edges.append((f"P{key}", list_id, "name-only", variant, "low", len(candidates), alias_only, False, strength, False))
            break
    return edges


def write(name, header, body):
    path = CSV_DIR / name
    with path.open("w", newline="", encoding="utf-8") as sink:
        writer = csv.writer(sink)
        writer.writerow(header)
        writer.writerows(body)
    return path


def lower(value):
    return str(value).lower()


def run(database):
    if database.exists():
        shutil.rmtree(database) if database.is_dir() else database.unlink()
    CSV_DIR.mkdir(parents=True, exist_ok=True)
    for stale in CSV_DIR.glob("*.csv"):
        stale.unlink()
    stats = Counter()
    provenance = fetch()
    registry = load_register()
    companies, persons, owns, bo_edges = build_ownership(registry, stats)
    exact, parsed = list_ids(registry)
    for prefix, pairs in exact.items():
        for _, number in pairs:
            if number not in companies:
                companies[number] = {"name": registry[number]["name"], "core": registry[number]["core"], "status": registry[number]["status"],
                                     "external": False, "jurisdiction": "LV"}
                stats[f"{prefix}_companies_added_by_number"] += 1
    births = {"ofac": ofac_births(), "uk": {}, "eu": defaultdict(set)}
    for row in read_work("eu_births.csv"):
        births["eu"][row["list_id"]].add((int(row["birth_year"]), int(row["birth_month"])))
    nodes = {
        "Company": write("companies.csv", ["id:ID(Entity)", "number:string", "name", "external:boolean", "status", "jurisdiction"],
                         [(f"C{n}", n, e["name"], lower(e["external"]), e["status"], e["jurisdiction"]) for n, e in sorted(companies.items())]),
        "Person": write("persons.csv", ["id:ID(Entity)", "key", "name", "birth_year:int", "birth_month:int", "nationality", "residence"],
                        [(f"P{k}", k, e["name"], e["year"] or "", e["month"] or "", e["nationality"], e["residence"]) for k, e in sorted(persons.items())]),
    }
    sanctioned = {row["sdn_id"]: row for row in read_work("sanctions.csv") if row["source"] == "OFAC_SDN"}
    nodes["Sanctioned"] = write("sanctioned.csv", ["id:ID(Entity)", "sdn_id:string", "name", "type", "programs"],
                                [(f"S{i}", i, r["name"], r["type"], r["programs"]) for i, r in sanctioned.items()])
    nodes["UKDesignated"] = write("ukdesignated.csv", ["id:ID(Entity)", "uk_id:string", "name", "type", "regime", "designation_source", "sanctions_imposed"],
                                  [(f"U{r['uk_id']}", r["uk_id"], r["name"], r["type"], r["regime"], r["designation_source"], r["sanctions_imposed"])
                                   for r in read_work("uk_designations.csv")])
    nodes["EUDesignated"] = write("eudesignated.csv", ["id:ID(Entity)", "list_id:string", "name", "type", "programme", "listed_on", "un_id", "address_countries"],
                                  [(f"E{r['list_id']}", r["list_id"], r["name"], r["type"], r["programme"], r["listed_on"], r["un_id"], r["address_countries"])
                                   for r in read_work("eu_designations.csv")])
    owns_header = [":START_ID(Entity)", ":END_ID(Entity)", "pct:float", "shares_lo:int", "shares_hi:int", "voting_lo:int", "voting_hi:int",
                   "appoints:int", "influence:int", "notified_on", "basis"]
    relationships = {
        "OWNS": [write("owns.csv", owns_header,
                       [(f"{k}{o}", f"C{t}", pct, lo, hi, "", "", "", "", since, "share capital") for k, o, t, pct, lo, hi, since in owns])],
        "BENEFICIAL_OWNER": [write("beneficial_owner.csv", [":START_ID(Entity)", ":END_ID(Entity)", "registered_on"],
                                   [(f"P{k}", f"C{n}", d) for k, n, d in bo_edges])],
    }
    listed_header = [":START_ID(Entity)", ":END_ID(Entity)", "method", "normalised_name", "confidence", "candidates:int",
                     "alias_only:boolean", "exact_id:boolean", "match_strength", "country_conflict:boolean"]
    edge_counts = {}
    for prefix, label, rel, id_prefix, id_column in REGIMES:
        edges = match(prefix, id_column, companies, persons, exact.get(prefix, set()), births[prefix], stats)
        edge_counts[rel] = len(edges)
        relationships[rel] = [write(f"{rel.lower()}.csv", listed_header,
                                    sorted({(s, f"{id_prefix}{i}", m, n, c, k, lower(a), lower(x), st, lower(cc)) for s, i, m, n, c, k, a, x, st, cc in edges}))]
    command = [RELATE, "import", "--database", str(database)]
    for label, path in nodes.items():
        command += ["--nodes", f"{label}={path}"]
    for rel, paths in relationships.items():
        command += ["--relationships", f"{rel}={','.join(str(p) for p in paths)}"]
    imported = subprocess.run(command, check=True, capture_output=True, text=True)
    summary = json.loads(imported.stdout.strip().splitlines()[-1])
    for statement in (*INDEX_STATEMENTS, "CREATE INDEX FOR (e:EUDesignated) ON (e.list_id)", (ROOT / "scripts/create_indexes.cypher").read_text()):
        subprocess.run([RELATE, "--database", str(database), statement], check=True, capture_output=True)
    return stats, provenance, parsed, exact, summary, owns, edge_counts


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--database", type=Path, default=DATABASE)
    args = parser.parse_args()
    started = time.time()
    stats, provenance, parsed, exact, summary, owns, edge_counts = run(args.database)
    pct_values = [o[3] for o in owns]
    lines = [f"store: {args.database.relative_to(ROOT)}"]
    for name, info in provenance.items():
        lines.append(f"source {name}: licence {info['licence']}, modified {info['modified']}, bytes {info['bytes']}, sha256 {info['sha256']}")
    lines.append(f"nodes by label: {json.dumps(summary['nodes_by_label'], sort_keys=True)}")
    lines.append(f"relationships by type: {json.dumps(summary['relationships_by_type'], sort_keys=True)}")
    lines.append(f"rejected rows: {summary['rejected']['total']}")
    lines.append(f"OWNS edges with exact pct: {len(owns)}; pct 100: {sum(p >= 99.9999 for p in pct_values)}; pct >= 50: {sum(p >= 50 for p in pct_values)}; "
                 f"pct exactly 50: {sum(abs(p - 50) < 1e-4 for p in pct_values)}; pct exactly 25: {sum(abs(p - 25) < 1e-4 for p in pct_values)}")
    lines.append(f"Latvian registration numbers parsed from lists (before register check): {json.dumps(parsed, sort_keys=True)}")
    lines.append(f"verified in the Latvian register: {json.dumps({k: len(v) for k, v in exact.items()}, sort_keys=True)}")
    lines.append(f"list edges written: {json.dumps(edge_counts, sort_keys=True)}")
    lines += [f"{key}: {value}" for key, value in sorted(stats.items())]
    lines.append(f"seconds: {time.time() - started:.0f}")
    COUNTS.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
