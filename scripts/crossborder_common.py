import csv
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import unicodedata
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_sanctions import normalise
from build_graph import person_normalised, RELATE, INDEX_STATEMENTS
from add_regimes import person_strength

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / "data/work"
SDN = ROOT / "data/raw/sdn.csv"
OFAC_ADD = ROOT / "data/raw/add.csv"
UK_XML = ROOT / "data/raw/uk_sanctions/UK-Sanctions-List.xml"
EU_XML = ROOT / "data/raw/eu_sanctions/eu_fsf.xml"
EU_NS = "{http://eu.europa.ec/fpi/fsd/export}"
GLEIF_ENTITIES = WORK / "gleif/global/entities.tsv"
FOREIGN_FORMS = {"LLC", "OOO", "LIMITED", "LTD", "INC", "GMBH", "JSC", "CO", "CORP", "PLC", "LLP", "SA", "AO", "PAO", "ZAO", "OAO", "TOO", "FZE", "FZCO", "BV", "AG", "DMCC"}
MONTHS = {m: i for i, m in enumerate(("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"), 1)}
OFAC_DOB = re.compile(r"DOB (?:(?:\d{1,2} )?([A-Z][a-z]{2}) )?(\d{4})")
REGIMES = (
    ("ofac", "Sanctioned", "LISTED_AS", "S", "sdn_id"),
    ("uk", "UKDesignated", "UK_LISTED_AS", "U", "uk_id"),
    ("eu", "EUDesignated", "EU_LISTED_AS", "E", "list_id"),
)
ISO3_TO_ISO2 = dict(pair.split(":") for pair in (
    "AFG:AF ALA:AX ALB:AL DZA:DZ ASM:AS AND:AD AGO:AO AIA:AI ATA:AQ ATG:AG ARG:AR ARM:AM ABW:AW AUS:AU AUT:AT AZE:AZ BHS:BS BHR:BH "
    "BGD:BD BRB:BB BLR:BY BEL:BE BLZ:BZ BEN:BJ BMU:BM BTN:BT BOL:BO BES:BQ BIH:BA BWA:BW BVT:BV BRA:BR IOT:IO BRN:BN BGR:BG BFA:BF "
    "BDI:BI CPV:CV KHM:KH CMR:CM CAN:CA CYM:KY CAF:CF TCD:TD CHL:CL CHN:CN CXR:CX CCK:CC COL:CO COM:KM COG:CG COD:CD COK:CK CRI:CR "
    "CIV:CI HRV:HR CUB:CU CUW:CW CYP:CY CZE:CZ DNK:DK DJI:DJ DMA:DM DOM:DO ECU:EC EGY:EG SLV:SV GNQ:GQ ERI:ER EST:EE SWZ:SZ ETH:ET "
    "FLK:FK FRO:FO FJI:FJ FIN:FI FRA:FR GUF:GF PYF:PF ATF:TF GAB:GA GMB:GM GEO:GE DEU:DE GHA:GH GIB:GI GRC:GR GRL:GL GRD:GD GLP:GP "
    "GUM:GU GTM:GT GGY:GG GIN:GN GNB:GW GUY:GY HTI:HT HMD:HM VAT:VA HND:HN HKG:HK HUN:HU ISL:IS IND:IN IDN:ID IRN:IR IRQ:IQ IRL:IE "
    "IMN:IM ISR:IL ITA:IT JAM:JM JPN:JP JEY:JE JOR:JO KAZ:KZ KEN:KE KIR:KI PRK:KP KOR:KR KWT:KW KGZ:KG LAO:LA LVA:LV LBN:LB LSO:LS "
    "LBR:LR LBY:LY LIE:LI LTU:LT LUX:LU MAC:MO MDG:MG MWI:MW MYS:MY MDV:MV MLI:ML MLT:MT MHL:MH MTQ:MQ MRT:MR MUS:MU MYT:YT MEX:MX "
    "FSM:FM MDA:MD MCO:MC MNG:MN MNE:ME MSR:MS MAR:MA MOZ:MZ MMR:MM NAM:NA NRU:NR NPL:NP NLD:NL NCL:NC NZL:NZ NIC:NI NER:NE NGA:NG "
    "NIU:NU NFK:NF MKD:MK MNP:MP NOR:NO OMN:OM PAK:PK PLW:PW PSE:PS PAN:PA PNG:PG PRY:PY PER:PE PHL:PH PCN:PN POL:PL PRT:PT PRI:PR "
    "QAT:QA REU:RE ROU:RO RUS:RU RWA:RW BLM:BL SHN:SH KNA:KN LCA:LC MAF:MF SPM:PM VCT:VC WSM:WS SMR:SM STP:ST SAU:SA SEN:SN SRB:RS "
    "SYC:SC SLE:SL SGP:SG SXM:SX SVK:SK SVN:SI SLB:SB SOM:SO ZAF:ZA SGS:GS SSD:SS ESP:ES LKA:LK SDN:SD SUR:SR SJM:SJ SWE:SE CHE:CH "
    "SYR:SY TWN:TW TJK:TJ TZA:TZ THA:TH TLS:TL TGO:TG TKL:TK TON:TO TTO:TT TUN:TN TUR:TR TKM:TM TCA:TC TUV:TV UGA:UG UKR:UA ARE:AE "
    "GBR:GB USA:US UMI:UM URY:UY UZB:UZ VUT:VU VEN:VE VNM:VN VGB:VG VIR:VI WLF:WF ESH:EH YEM:YE ZMB:ZM ZWE:ZW XKX:XK"
).split())


def fold(text):
    return "".join(c for c in unicodedata.normalize("NFKD", text or "") if not unicodedata.combining(c))


def name_matcher(forms):
    def match_name(name):
        text = " " + fold(normalise(name or "", "entity")) + " "
        for form in forms:
            if text.strip() != form:
                text = text.replace(f" {form} ", " ")
        return " ".join(text.split())
    return match_name


def foreign_number(prefix, match_name, name):
    return prefix + hashlib.sha1(match_name(name).encode()).hexdigest()[:10].upper()


def list_ids(registry, country_name, iso2, number_pattern):
    found = defaultdict(set)
    ofac_pattern = re.compile(rf"(?<![\dA-Z])({number_pattern}) \({re.escape(country_name)}\)")
    bare = re.compile(rf"(?<!\d)({number_pattern})(?!\d)")
    with SDN.open(newline="", encoding="utf-8", errors="replace") as handle:
        for row in csv.reader(handle, skipinitialspace=True):
            if len(row) > 11:
                for number in ofac_pattern.findall(row[11]):
                    found["ofac"].add((row[0].strip(), number))
    for designation in ET.parse(UK_XML).getroot().iter("Designation"):
        text = " ".join(designation.itertext())
        if country_name in text:
            uid = (designation.findtext("UniqueID") or "").strip()
            for number in bare.findall(text):
                found["uk"].add((uid, number))
    for entry in ET.parse(EU_XML).getroot().findall(f"{EU_NS}sanctionEntity"):
        list_id = entry.get("euReferenceNumber") or f"EU-LOGICAL-{entry.get('logicalId')}"
        for ident in entry.findall(f"{EU_NS}identification"):
            if ident.get("countryIso2Code") == iso2:
                for number in bare.findall((ident.get("number") or "").replace(" ", "")):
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


def list_index(prefix, id_column, match_name):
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


def list_countries(prefix, country_name, iso2):
    countries = defaultdict(set)
    if prefix == "ofac":
        with OFAC_ADD.open(newline="", encoding="utf-8", errors="replace") as handle:
            for row in csv.reader(handle, skipinitialspace=True):
                if len(row) > 4 and row[4].strip() not in ("", "-0-"):
                    countries[row[0].strip()].add(iso2 if row[4].strip() == country_name else row[4].strip())
    elif prefix == "uk":
        for designation in ET.parse(UK_XML).getroot().iter("Designation"):
            uid = (designation.findtext("UniqueID") or "").strip()
            for node in designation.iter("AddressCountry"):
                text = (node.text or "").strip()
                if text:
                    countries[uid].add(iso2 if text == country_name else text)
    else:
        for row in read_work("eu_designations.csv"):
            countries[row["list_id"]].update(c for c in row["address_countries"].split("|") if c)
    return countries


def list_entity_names(prefix, id_column, match_name):
    name_file = {"ofac": "sanctions.csv", "uk": "uk_sanctions.csv", "eu": "eu_sanctions.csv"}[prefix]
    names = defaultdict(set)
    for row in read_work(name_file):
        if row["type"] == "entity":
            names[(row[id_column], match_name(row["name"]))].add(row["name"])
    return names


def foreign_form(raw_names):
    return all(set(re.sub(r"[^\w\s]", " ", fold(n).upper()).split()) & FOREIGN_FORMS for n in raw_names)


def match(prefix, id_column, companies, persons, exact, births, stats, match_name, country_name, iso2):
    index = list_index(prefix, id_column, match_name)
    countries = list_countries(prefix, country_name, iso2)
    raw_names = list_entity_names(prefix, id_column, match_name)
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
                if entry["jurisdiction"] == iso2:
                    known = countries.get(list_id, set())
                    if known and iso2 not in known:
                        stats[f"{prefix}_{iso2.lower()}_company_name_edges_dropped_list_address_outside_{iso2.lower()}"] += 1
                        continue
                    if not known and foreign_form(raw_names.get((list_id, key), set())):
                        stats[f"{prefix}_{iso2.lower()}_company_name_edges_dropped_foreign_legal_form"] += 1
                        continue
                edges.append((f"C{number}", list_id, "exact-normalised-name", key, "medium", len(candidates), alias_only, False, "name_only", False))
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


def write(csv_dir, name, header, body):
    path = csv_dir / name
    with path.open("w", newline="", encoding="utf-8") as sink:
        writer = csv.writer(sink)
        writer.writerow(header)
        writer.writerows(body)
    return path


def lower(value):
    return str(value).lower()


def build_store(database, csv_dir, companies, persons, owns, bo_edges, registry, stats, match_name, country_name, iso2, number_pattern):
    if database.exists():
        shutil.rmtree(database) if database.is_dir() else database.unlink()
    csv_dir.mkdir(parents=True, exist_ok=True)
    for stale in csv_dir.glob("*.csv"):
        stale.unlink()
    exact, parsed = list_ids(set(registry) | set(companies), country_name, iso2, number_pattern)
    for prefix, pairs in exact.items():
        for _, number in pairs:
            if number not in companies:
                entry = registry[number]
                companies[number] = {"name": entry["name"], "core": entry["core"], "status": entry["status"], "external": False,
                                     "jurisdiction": iso2, "country": iso2, "foreign_id": ""}
                stats[f"{prefix}_companies_added_by_number"] += 1
    births = {"ofac": ofac_births(), "uk": {}, "eu": defaultdict(set)}
    for row in read_work("eu_births.csv"):
        births["eu"][row["list_id"]].add((int(row["birth_year"]), int(row["birth_month"])))
    nodes = {
        "Company": write(csv_dir, "companies.csv", ["id:ID(Entity)", "number:string", "name", "external:boolean", "status", "jurisdiction", "country", "foreign_id:string"],
                         [(f"C{n}", n, e["name"], lower(e["external"]), e["status"], e["jurisdiction"], e.get("country", ""), e.get("foreign_id", ""))
                          for n, e in sorted(companies.items())]),
        "Person": write(csv_dir, "persons.csv", ["id:ID(Entity)", "key", "name", "birth_year:int", "birth_month:int", "nationality", "residence"],
                        [(f"P{k}", k, e["name"], e["year"] or "", e["month"] or "", e["nationality"], e["residence"]) for k, e in sorted(persons.items())]),
    }
    sanctioned = {row["sdn_id"]: row for row in read_work("sanctions.csv") if row["source"] == "OFAC_SDN"}
    nodes["Sanctioned"] = write(csv_dir, "sanctioned.csv", ["id:ID(Entity)", "sdn_id:string", "name", "type", "programs"],
                                [(f"S{i}", i, r["name"], r["type"], r["programs"]) for i, r in sanctioned.items()])
    nodes["UKDesignated"] = write(csv_dir, "ukdesignated.csv", ["id:ID(Entity)", "uk_id:string", "name", "type", "regime", "designation_source", "sanctions_imposed"],
                                  [(f"U{r['uk_id']}", r["uk_id"], r["name"], r["type"], r["regime"], r["designation_source"], r["sanctions_imposed"])
                                   for r in read_work("uk_designations.csv")])
    nodes["EUDesignated"] = write(csv_dir, "eudesignated.csv", ["id:ID(Entity)", "list_id:string", "name", "type", "programme", "listed_on", "un_id", "address_countries"],
                                  [(f"E{r['list_id']}", r["list_id"], r["name"], r["type"], r["programme"], r["listed_on"], r["un_id"], r["address_countries"])
                                   for r in read_work("eu_designations.csv")])
    owns_header = [":START_ID(Entity)", ":END_ID(Entity)", "pct:float", "shares_lo:int", "shares_hi:int", "voting_lo:int", "voting_hi:int",
                   "appoints:int", "influence:int", "notified_on", "basis"]
    relationships = {
        "OWNS": [write(csv_dir, "owns.csv", owns_header,
                       [(f"{k}{o}", f"C{t}", pct, lo, hi, "", "", "", "", since, basis) for k, o, t, pct, lo, hi, since, basis in owns])],
        "BENEFICIAL_OWNER": [write(csv_dir, "beneficial_owner.csv", [":START_ID(Entity)", ":END_ID(Entity)", "registered_on", "method"],
                                   [(f"P{k}", f"C{n}", d, m) for k, n, d, m in bo_edges])],
    }
    listed_header = [":START_ID(Entity)", ":END_ID(Entity)", "method", "normalised_name", "confidence", "candidates:int",
                     "alias_only:boolean", "exact_id:boolean", "match_strength", "country_conflict:boolean"]
    edge_counts = {}
    for prefix, label, rel, id_prefix, id_column in REGIMES:
        edges = match(prefix, id_column, companies, persons, exact.get(prefix, set()), births[prefix], stats, match_name, country_name, iso2)
        edge_counts[rel] = len(edges)
        relationships[rel] = [write(csv_dir, f"{rel.lower()}.csv", listed_header,
                                    sorted({(s, f"{id_prefix}{i}", m, n, c, k, lower(a), lower(x), st, lower(cc)) for s, i, m, n, c, k, a, x, st, cc in edges}))]
    command = [RELATE, "import", "--database", str(database)]
    for label, path in nodes.items():
        command += ["--nodes", f"{label}={path}"]
    for rel, paths in relationships.items():
        paths = [path for path in paths if sum(1 for _ in Path(path).open(encoding="utf-8")) > 1]
        if not paths:
            stats[f"relationship_type_without_rows_{rel}"] = 0
            continue
        command += ["--relationships", f"{rel}={','.join(str(p) for p in paths)}"]
    imported = subprocess.run(command, check=True, capture_output=True, text=True)
    summary = json.loads(imported.stdout.strip().splitlines()[-1])
    for statement in (*INDEX_STATEMENTS, "CREATE INDEX FOR (e:EUDesignated) ON (e.list_id)", (ROOT / "scripts/create_indexes.cypher").read_text()):
        subprocess.run([RELATE, "--database", str(database), statement], check=True, capture_output=True)
    return exact, parsed, summary, edge_counts


def report_lines(database, provenance, summary, owns, parsed, exact, edge_counts, stats, country_label):
    pct_values = [o[3] for o in owns]
    lines = [f"store: {database.relative_to(ROOT)}"]
    for name, info in provenance.items():
        lines.append(f"source {name}: " + ", ".join(f"{k} {v}" for k, v in info.items()))
    lines.append(f"nodes by label: {json.dumps(summary['nodes_by_label'], sort_keys=True)}")
    lines.append(f"relationships by type: {json.dumps(summary['relationships_by_type'], sort_keys=True)}")
    lines.append(f"rejected rows: {summary['rejected']['total']}")
    lines.append(f"OWNS edges with exact pct: {len(owns)}; pct 100: {sum(p >= 99.9999 for p in pct_values)}; pct >= 50: {sum(p >= 50 for p in pct_values)}; "
                 f"pct exactly 50: {sum(abs(p - 50) < 1e-4 for p in pct_values)}; pct exactly 25: {sum(abs(p - 25) < 1e-4 for p in pct_values)}")
    lines.append(f"{country_label} registration numbers parsed from lists (before register check): {json.dumps(parsed, sort_keys=True)}")
    lines.append(f"verified in the {country_label} register: {json.dumps({k: len(v) for k, v in exact.items()}, sort_keys=True)}")
    lines.append(f"list edges written: {json.dumps(edge_counts, sort_keys=True)}")
    lines += [f"{key}: {value}" for key, value in sorted(stats.items())]
    return lines


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def json_array_objects(handle_text):
    decoder = json.JSONDecoder()
    buffer = ""
    started = False
    while True:
        chunk = handle_text.read(1 << 22)
        buffer += chunk
        if not started:
            if "[" not in buffer:
                if not chunk:
                    return
                continue
            buffer = buffer[buffer.index("[") + 1:]
            started = True
        position = 0
        while True:
            while position < len(buffer) and buffer[position] in " \r\n\t,":
                position += 1
            if position >= len(buffer) or buffer[position] == "]":
                break
            try:
                item, end = decoder.raw_decode(buffer, position)
            except json.JSONDecodeError:
                break
            yield item
            position = end
        buffer = buffer[position:]
        if not chunk:
            return


def iso_date(text):
    match_date = re.match(r"^(\d{2})\.(\d{2})\.(\d{4})$", text or "")
    return f"{match_date.group(3)}-{match_date.group(2)}-{match_date.group(1)}" if match_date else (text or "")


def publish(database, code):
    target = ROOT / f"linkmap-{code}.rl"
    shutil.copy2(database, target)
    return f"published: {target.relative_to(ROOT)}, {target.stat().st_size} bytes, sha256 {sha256(target)}"
