import argparse
import csv
import glob
import json
import re
import shutil
import sys
import tempfile
import zipfile
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_graph import person_key, person_normalised
from common_name_guard import relate, replace_with_compact

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
WORK = ROOT / "data" / "work"
BUILD = WORK / "rebuild2" / "csv"
PSC_PARTS = sorted(glob.glob(str(RAW / "psc_snapshot_2026-12-01" / "psc-snapshot-2026-12-01_*of33.zip")))
GUARD = ROOT / "results" / "common_name_guard.txt"
SUPPORT = ROOT / "results" / "support_set.txt"
VERDICTS = ROOT / "results" / "four_regime_verdicts.tsv"
OUTPUT = ROOT / "results" / "nationality_check.txt"
MIN_SHARED_TOKENS = 2
WORKERS = 4
PERSON_KINDS = {"individual-person-with-significant-control"}
RELATIONSHIPS = {"S": "LISTED_AS", "U": "UK_LISTED_AS", "E": "EU_LISTED_AS"}
LIST_LABELS = {"S": "OFAC SDN", "U": "UK", "E": "EU"}
NOT_NAMED = "not named: nationality and residence differ from the list"
NATIONALITY_RULE = ("nationality rule: a dob_match whose PSC nationality and residence share no country with the nationality, citizenship or address "
                    "countries the list states (CONFLICT) becomes match_strength 'nationality_conflict' with name_lead = true, a lead that no sanctions "
                    "statement counts as a listed party; an edge where either side states no country (UNKNOWN) keeps its dob_match")

COUNTRY_WORDS = {
    "GB": "united kingdom|uk|u k|great britain|britain|british|england|english|wales|welsh|scotland|scottish|northern ireland|"
          "northern irish|united kingdom of great britain and northern ireland|citizen of the united kingdom|"
          "british national overseas|isle of man|jersey|guernsey|channel islands",
    "IE": "ireland|irish|republic of ireland",
    "RU": "russia|russian|russian federation",
    "UA": "ukraine|ukrainian",
    "BY": "belarus|belarusian|belarussian|byelorussian",
    "CN": "china|chinese|peoples republic of china|people s republic of china|prc",
    "HK": "hong kong|hong kong sar|hongkonger|hong konger|hong kong chinese",
    "MO": "macau|macao|macanese",
    "TW": "taiwan|taiwanese",
    "IR": "iran|iranian|islamic republic of iran|iran islamic republic of|persian",
    "IQ": "iraq|iraqi",
    "SY": "syria|syrian|syrian arab republic",
    "LB": "lebanon|lebanese",
    "TR": "turkey|turkish|turkiye|t rkiye",
    "AE": "united arab emirates|uae|emirati|emirian|dubai|abu dhabi",
    "SA": "saudi arabia|saudi|saudi arabian",
    "QA": "qatar|qatari",
    "KW": "kuwait|kuwaiti",
    "BH": "bahrain|bahraini",
    "OM": "oman|omani",
    "YE": "yemen|yemeni",
    "JO": "jordan|jordanian",
    "IL": "israel|israeli",
    "PS": "palestine|palestinian|west bank|gaza|gaza strip|occupied palestinian territories|occupied palestinian territory",
    "EG": "egypt|egyptian",
    "LY": "libya|libyan",
    "SD": "sudan|sudanese",
    "SS": "south sudan|south sudanese",
    "SO": "somalia|somali",
    "ET": "ethiopia|ethiopian",
    "ER": "eritrea|eritrean",
    "KE": "kenya|kenyan",
    "UG": "uganda|ugandan",
    "TZ": "tanzania|tanzanian",
    "NG": "nigeria|nigerian",
    "GH": "ghana|ghanaian",
    "ZA": "south africa|south african",
    "ZW": "zimbabwe|zimbabwean",
    "ZM": "zambia|zambian",
    "AO": "angola|angolan",
    "CD": "democratic republic of the congo|congo democratic republic of the|congo democratic republic of|congo kinshasa|congolese drc|drc|dr congo",
    "CG": "republic of the congo|congo|congolese|congo brazzaville",
    "CM": "cameroon|cameroonian",
    "ML": "mali|malian",
    "CF": "central african republic|central african",
    "MA": "morocco|moroccan",
    "DZ": "algeria|algerian",
    "TN": "tunisia|tunisian",
    "AF": "afghanistan|afghan",
    "PK": "pakistan|pakistani",
    "IN": "india|indian",
    "BD": "bangladesh|bangladeshi",
    "LK": "sri lanka|sri lankan",
    "NP": "nepal|nepalese|nepali",
    "MM": "myanmar|burma|burmese",
    "TH": "thailand|thai",
    "VN": "vietnam|viet nam|vietnamese",
    "KH": "cambodia|cambodian",
    "LA": "laos|lao|laotian",
    "MY": "malaysia|malaysian",
    "SG": "singapore|singaporean",
    "ID": "indonesia|indonesian",
    "PH": "philippines|filipino|philippine",
    "KP": "north korea|korea north|democratic people s republic of korea|dprk|north korean|korea democratic people s republic of",
    "KR": "south korea|korea south|republic of korea|south korean|korean|korea",
    "JP": "japan|japanese",
    "MN": "mongolia|mongolian",
    "KZ": "kazakhstan|kazakh|kazakhstani|kazakh soviet socialist republic",
    "UZ": "uzbekistan|uzbek|uzbekistani",
    "KG": "kyrgyzstan|kyrgyz|kyrgyzstani",
    "TJ": "tajikistan|tajik|tajikistani",
    "TM": "turkmenistan|turkmen",
    "AZ": "azerbaijan|azerbaijani|azeri",
    "AM": "armenia|armenian",
    "GE": "georgia|georgian",
    "MD": "moldova|moldovan|republic of moldova",
    "RO": "romania|romanian",
    "BG": "bulgaria|bulgarian",
    "RS": "serbia|serbian",
    "ME": "montenegro|montenegrin",
    "BA": "bosnia and herzegovina|bosnia|bosnian",
    "HR": "croatia|croatian",
    "SI": "slovenia|slovenian|slovene",
    "MK": "north macedonia|macedonia|macedonian",
    "AL": "albania|albanian",
    "XK": "kosovo|kosovan|kosovar",
    "GR": "greece|greek|hellenic",
    "CY": "cyprus|cypriot",
    "MT": "malta|maltese",
    "IT": "italy|italian",
    "ES": "spain|spanish",
    "PT": "portugal|portuguese",
    "FR": "france|french",
    "MC": "monaco|monegasque",
    "DE": "germany|german",
    "AT": "austria|austrian",
    "CH": "switzerland|swiss",
    "LI": "liechtenstein",
    "BE": "belgium|belgian",
    "NL": "netherlands|dutch|the netherlands|holland",
    "LU": "luxembourg|luxembourger|luxembourgish",
    "DK": "denmark|danish",
    "SE": "sweden|swedish",
    "NO": "norway|norwegian",
    "FI": "finland|finnish",
    "IS": "iceland|icelandic",
    "EE": "estonia|estonian",
    "LV": "latvia|latvian",
    "LT": "lithuania|lithuanian",
    "PL": "poland|polish",
    "CZ": "czech republic|czechia|czech",
    "SK": "slovakia|slovak|slovakian",
    "HU": "hungary|hungarian",
    "US": "united states|united states of america|usa|us|american|u s a",
    "CA": "canada|canadian",
    "MX": "mexico|mexican",
    "GT": "guatemala|guatemalan",
    "HN": "honduras|honduran",
    "SV": "el salvador|salvadoran|salvadorean",
    "NI": "nicaragua|nicaraguan",
    "CR": "costa rica|costa rican",
    "PA": "panama|panamanian",
    "CU": "cuba|cuban",
    "DO": "dominican republic|citizen of the dominican republic",
    "HT": "haiti|haitian",
    "JM": "jamaica|jamaican",
    "VE": "venezuela|venezuelan",
    "CO": "colombia|colombian",
    "EC": "ecuador|ecuadorian",
    "PE": "peru|peruvian",
    "BO": "bolivia|bolivian",
    "CL": "chile|chilean",
    "AR": "argentina|argentine|argentinian",
    "UY": "uruguay|uruguayan",
    "PY": "paraguay|paraguayan",
    "BR": "brazil|brazilian",
    "AU": "australia|australian",
    "NZ": "new zealand|new zealander",
    "VG": "british virgin islands|virgin islands british|bvi",
    "KY": "cayman islands|caymanian",
    "BS": "bahamas|bahamian|the bahamas",
    "BZ": "belize|belizean",
    "SC": "seychelles|seychellois",
    "MU": "mauritius|mauritian",
    "MH": "marshall islands|marshallese",
    "GI": "gibraltar|gibraltarian",
    "KN": "saint kitts and nevis|st kitts and nevis|kittitian",
    "AG": "antigua and barbuda|antiguan",
    "DM": "dominica|dominican",
    "GD": "grenada|grenadian",
    "LC": "saint lucia|st lucia|saint lucian",
    "VU": "vanuatu|vanuatuan",
    "TT": "trinidad and tobago|trinidadian",
    "BB": "barbados|barbadian",
    "SN": "senegal|senegalese",
    "CI": "cote d ivoire|ivory coast|ivorian",
    "BF": "burkina faso|burkinabe",
    "NE": "niger|nigerien",
    "TD": "chad|chadian",
    "RW": "rwanda|rwandan",
    "BI": "burundi|burundian",
    "MZ": "mozambique|mozambican",
    "MW": "malawi|malawian",
    "BW": "botswana|motswana",
    "NA": "namibia|namibian",
    "GN": "guinea|guinean",
    "SL": "sierra leone|sierra leonean",
    "LR": "liberia|liberian",
    "GM": "gambia|gambian|the gambia",
    "TG": "togo|togolese",
    "BJ": "benin|beninese",
    "MR": "mauritania|mauritanian",
    "DJ": "djibouti|djiboutian",
    "MV": "maldives|maldivian",
    "BN": "brunei|bruneian",
    "FJ": "fiji|fijian",
    "SM": "san marino|sammarinese",
    "AD": "andorra|andorran",
}
COUNTRY = {word: code for code, words in COUNTRY_WORDS.items() for word in words.split("|")}
SPLIT = re.compile(r"\s*(?:,|/|;|&|\band\b|\+)\s*")


def fold(text):
    return " ".join(re.sub(r"[^a-z ]", " ", (text or "").casefold().replace("ü", "u")).split())


def countries_of(text, unmapped):
    text = (text or "").strip()
    if not text:
        return set()
    whole = COUNTRY.get(fold(text))
    if whole:
        return {whole}
    found = set()
    for part in SPLIT.split(text.casefold()):
        folded = fold(part)
        if not folded or folded in ("not specified", "unknown", "none", "n a", "na", "other"):
            continue
        code = COUNTRY.get(folded) or COUNTRY.get(folded.removeprefix("the ")) or COUNTRY.get(folded.removesuffix(" citizen"))
        if code:
            found.add(code)
        else:
            unmapped[folded] += 1
    return found


def kept_names():
    names = set()
    for line in GUARD.read_text().splitlines():
        parts = [p.strip() for p in line.split("|")]
        if len(parts) == 4 and parts[2] == "yes":
            names.add(parts[3])
    return names


def parse_ranges(text):
    return [tuple(int(x) for x in part.split(":")) for part in (text or "").split("|") if part]


def strength(year, month, dobs):
    if not year or not month:
        return "name_only"
    if not dobs:
        return "name_only"
    ym = int(year) * 12 + int(month) - 1
    if any(p == 1 and a <= ym <= b for a, b, p in dobs):
        return "dob_match"
    if all(ym < a or ym > b for a, b, _ in dobs):
        return "dob_conflict"
    return "name_only"


def eu_strength(year, month, births):
    if not births or not year:
        return "name_only"
    if month and (int(year), int(month)) in births:
        return "dob_match"
    if all(abs(int(year) - y) > 2 for y, _ in births):
        return "dob_conflict"
    return "name_only"


def read_csv(path):
    with open(path, newline="", encoding="utf-8") as handle:
        yield from csv.DictReader(handle)


def target_persons(names):
    persons = {}
    for row in read_csv(BUILD / "persons.csv"):
        if row["name"] in names:
            persons[row["id:ID(Entity)"]] = row
    return persons


def reconstruct_edges(persons):
    dobs = {}
    for path in glob.glob(str(BUILD / "person-matching" / "listed_dobs_*.csv")):
        for row in read_csv(path):
            dobs[row["id"]] = parse_ranges(row["dobs"])
    edges = []
    existing = set()
    for prefix, file_name in (("S", "listed_as_person.csv"), ("U", "uk_listed_as_person.csv")):
        for row in read_csv(BUILD / file_name):
            person = row[":START_ID(Entity)"]
            if person not in persons:
                continue
            entry = row[":END_ID(Entity)"]
            existing.add((person, entry))
            p = persons[person]
            edges.append({"person": person, "entry": entry, "method": row["method"], "matched_name": row["normalised_name"],
                          "alias_only": row["alias_only:boolean"] == "true", "candidates": int(row["candidates:int"]),
                          "strength": strength(p["birth_year:int"], p["birth_month:int"], dobs.get(entry))})
    best = {}
    for path in glob.glob(str(BUILD / "person-matching" / "candidates_*.csv")):
        for row in read_csv(path):
            person, entry = row["person"], row["entry"]
            if person not in persons or (person, entry) in existing:
                continue
            person_tokens = row["key"].split("|")[0].upper().split()
            list_tokens = row["name"].split()
            if sum(t in list_tokens for t in person_tokens) < MIN_SHARED_TOKENS or person_tokens[-1] not in list_tokens:
                continue
            p = persons[person]
            if strength(p["birth_year:int"], p["birth_month:int"], dobs.get(entry)) != "dob_match":
                continue
            if (person, entry) not in best or float(row["similarity"]) > float(best[(person, entry)]["similarity"]):
                best[(person, entry)] = row
    for (person, entry), row in best.items():
        edges.append({"person": person, "entry": entry, "method": "name-vector+dob", "matched_name": row["name"],
                      "alias_only": row["alias"] == "true", "candidates": 1, "strength": "dob_match"})
    eu_index = defaultdict(dict)
    for row in read_csv(WORK / "eu_sanctions.csv"):
        if row["type"] == "individual":
            known = eu_index[row["normalised_name"]]
            known[row["list_id"]] = known.get(row["list_id"], True) and row["source"].endswith("ALIAS")
    eu_births = defaultdict(set)
    for row in read_csv(WORK / "eu_births.csv"):
        eu_births[row["list_id"]].add((int(row["birth_year"]), int(row["birth_month"])))
    for person, p in persons.items():
        normalised = person_normalised(p["name"])
        if len(normalised.split()) < 2:
            continue
        for list_id, alias_only in eu_index.get(normalised, {}).items():
            edges.append({"person": person, "entry": f"E{list_id}", "method": "name-only", "matched_name": normalised,
                          "alias_only": alias_only, "candidates": len(eu_index[normalised]),
                          "strength": eu_strength(p["birth_year:int"], p["birth_month:int"], eu_births.get(list_id))})
    return [e for e in edges if e["strength"] == "dob_match"]


def ofac_entries(ids):
    entries = {i: {"name": "", "primary": "", "nationality": set(), "address": set(), "birth": set(), "raw": []} for i in ids}
    with open(RAW / "sdn.csv", newline="", encoding="utf-8", errors="replace") as handle:
        for row in csv.reader(handle, skipinitialspace=True):
            if not row or row[0].strip() not in entries:
                continue
            entry = entries[row[0].strip()]
            entry["name"] = row[1].strip()
            entry["primary"] = fold(row[1])
            for item in row[11].split(";") if len(row) > 11 else []:
                item = item.strip().rstrip(".")
                found = re.match(r"^(nationality|citizen|alt\. nationality|alt\. citizen)\s+(.*)$", item, re.I)
                if found:
                    entry["raw"].append(item)
                    entry["nationality"].add(found.group(2).strip())
                pob = re.match(r"^(?:alt\. )?POB\s+(.*)$", item, re.I)
                if pob:
                    entry["birth"].add(pob.group(1).split(",")[-1].strip())
    with open(RAW / "add.csv", newline="", encoding="utf-8", errors="replace") as handle:
        for row in csv.reader(handle, skipinitialspace=True):
            if len(row) > 4 and row[0].strip() in entries:
                country = row[4].strip()
                if country and country != "-0-":
                    entries[row[0].strip()]["address"].add(country)
    return entries


def uk_entries(ids):
    entries = {}
    for designation in ET.parse(RAW / "uk_sanctions" / "UK-Sanctions-List.xml").getroot().findall("Designation"):
        unique = (designation.findtext("UniqueID") or "").strip()
        if unique not in ids:
            continue
        primary = ""
        for name in designation.iter("Name"):
            if (name.findtext("NameType") or "").strip().casefold() == "primary name":
                primary = " ".join((name.findtext(f"Name{i}") or "").strip() for i in (1, 2, 3, 4, 5, 6)).strip()
        entries[unique] = {
            "name": " ".join(primary.split()), "primary": fold(primary),
            "nationality": {(n.text or "").strip() for n in designation.iter("Nationality") if (n.text or "").strip()},
            "address": {(n.text or "").strip() for n in designation.iter("AddressCountry") if (n.text or "").strip()},
            "birth": {(n.text or "").strip() for n in designation.iter("CountryOfBirth") if (n.text or "").strip()},
        }
    return entries


def eu_entries(ids):
    entries = {}
    for _, element in ET.iterparse(RAW / "eu_sanctions" / "eu_fsf.xml"):
        if not element.tag.endswith("sanctionEntity"):
            continue
        reference = element.get("euReferenceNumber")
        if reference in ids:
            names = sorted((n.get("wholeName", "") for n in element if n.tag.endswith("nameAlias")), key=lambda name: not name.isascii())
            entries[reference] = {
                "name": names[0] if names else "", "primary": fold(names[0]) if names else "",
                "nationality": {n.get("countryDescription") for n in element if n.tag.endswith("citizenship") and n.get("countryIso2Code") not in (None, "", "00")},
                "address": {n.get("countryDescription") for n in element if n.tag.endswith("address") and n.get("countryIso2Code") not in (None, "", "00")},
                "birth": {n.get("countryDescription") for n in element if n.tag.endswith("birthdate") and n.get("countryIso2Code") not in (None, "", "00")},
            }
        element.clear()
    return entries


def scan_part(args):
    path, keys, surnames = args
    pattern = re.compile(rb"\b(?:" + b"|".join(re.escape(s.encode()) for s in surnames) + rb")\b", re.I)
    found = []
    lines = 0
    with zipfile.ZipFile(path) as archive:
        for member in archive.namelist():
            with archive.open(member) as handle:
                for line in handle:
                    lines += 1
                    if not pattern.search(line):
                        continue
                    record = json.loads(line)
                    data = record.get("data") or {}
                    if data.get("kind") not in PERSON_KINDS:
                        continue
                    birth = data.get("date_of_birth") or {}
                    key = person_key(data.get("name", ""), birth.get("year", ""), birth.get("month", ""))
                    if key not in keys:
                        continue
                    found.append({"key": key, "company": record.get("company_number", ""), "name": data.get("name", ""),
                                  "nationality": data.get("nationality", ""), "residence": data.get("country_of_residence", ""),
                                  "address_country": (data.get("address") or {}).get("country", ""),
                                  "ceased": bool(data.get("ceased_on")), "notified_on": data.get("notified_on", "")})
    return path, lines, found


def scan_psc(keys):
    surnames = sorted({key.split("|")[0].split()[-1] for key in keys})
    records = defaultdict(list)
    total = 0
    with ProcessPoolExecutor(WORKERS) as pool:
        for _, lines, found in pool.map(scan_part, [(p, keys, surnames) for p in PSC_PARTS]):
            total += lines
            for item in found:
                records[item["key"]].append(item)
    return records, total


def load_verdicts():
    verdicts = {}
    for row in read_csv_tsv(VERDICTS):
        parts = []
        for regime in ("ofac", "uk", "eu", "un"):
            value = row[f"{regime}_verdict"]
            if value and not value.startswith("not "):
                parts.append(f"{regime.upper()} {value}")
        if parts:
            verdicts[row["number"]] = "; ".join(parts)
    return verdicts


def read_csv_tsv(path):
    with open(path, newline="", encoding="utf-8") as handle:
        yield from csv.DictReader(handle, delimiter="\t")


FACT = re.compile(r"^   [-+] (.+?) -> (.+?), (band (\d+)-(\d+)%|.*list match: (\S+) \((\w+)\)).*relationship (\S+)$")
HEADER = re.compile(r"^(\d+)\. (.+?): aggregate")
TRAILING_ID = re.compile(r"^(.*) \(([^()]*)\)$")
NUMBER = re.compile(r"^[A-Z]{0,2}\d{6,8}$")
OFAC_TARGET = re.compile(r"^OFAC SDN (\d+) ")


def node_of(text):
    found = TRAILING_ID.match(text)
    if found:
        return f"C:{found.group(2)}", found.group(1)
    if NUMBER.match(text):
        return f"C:{text}", text
    return f"P:{text}", text


def support_graph():
    owns = {}
    listings = defaultdict(set)
    companies = []
    for line in SUPPORT.read_text().splitlines():
        header = HEADER.match(line)
        if header:
            companies.append(node_of(header.group(2))[0])
            continue
        fact = FACT.match(line)
        if not fact:
            continue
        owner = node_of(fact.group(1))[0]
        if fact.group(4):
            owns[fact.group(8)] = (owner, node_of(fact.group(2))[0], int(fact.group(4)))
        else:
            target = OFAC_TARGET.match(fact.group(2))
            listings[owner].add((target.group(1) if target else fact.group(2), fact.group(7)))
    return companies, list(owns.values()), listings


def confirmed(edges, blockers, rounds=8):
    inbound = defaultdict(list)
    for owner, owned, lo in edges:
        inbound[owned].append((owner, lo))
    blocked = set(blockers)
    for _ in range(rounds):
        grown = {node for node, owners in inbound.items()
                 if min(100, sum(lo for owner, lo in owners if owner in blocked)) >= 50}
        if grown | set(blockers) == blocked:
            break
        blocked = grown | set(blockers)
    return {node for node, owners in inbound.items() if min(100, sum(lo for owner, lo in owners if owner in blocked)) >= 50}


def classify(psc_codes, list_codes):
    if not psc_codes or not list_codes:
        return "UNKNOWN"
    return "AGREE" if psc_codes & list_codes else "CONFLICT"


def apply_guard(database, conflicts):
    work = Path(tempfile.mkdtemp(dir=WORK))
    copy = work / "guard.rl"
    shutil.copyfile(database, copy)
    pairs = [{"key": r["key"], "entry": r["list"] + r["entry"], "relationship": r["relationship"]} for r in conflicts]
    relate(copy, "UNWIND $pairs AS pair MATCH (p:Person {key: pair.key})-[l]->(s {id: pair.entry}) "
                 "WHERE type(l) = pair.relationship AND l.match_strength = 'dob_match' "
                 "SET l.match_strength = 'nationality_conflict', l.name_lead = true", {"pairs": pairs}, write=True)
    marked = relate(copy, "MATCH (:Person)-[l]->() WHERE l.match_strength = 'nationality_conflict' "
                          "RETURN type(l) AS relationship, count(*) AS edges ORDER BY relationship")
    replace_with_compact(copy, database, work)
    return marked


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", type=Path, action="append", default=[])
    args = parser.parse_args()
    names = kept_names()
    persons = target_persons(names)
    edges = reconstruct_edges(persons)
    by_relationship = Counter(RELATIONSHIPS[e["entry"][0]] for e in edges)
    matched_persons = sorted({e["person"] for e in edges})
    keys = {persons[p]["key"]: p for p in matched_persons}
    ofac = ofac_entries({e["entry"][1:] for e in edges if e["entry"][0] == "S"})
    uk = uk_entries({e["entry"][1:] for e in edges if e["entry"][0] == "U"})
    eu = eu_entries({e["entry"][1:] for e in edges if e["entry"][0] == "E"})
    lists = {"S": ofac, "U": uk, "E": eu}
    records, lines = scan_psc(set(keys))
    verdicts = load_verdicts()
    unmapped = Counter()
    rows = []
    for edge in edges:
        person = persons[edge["person"]]
        entry = lists[edge["entry"][0]].get(edge["entry"][1:], {"name": "", "primary": "", "nationality": set(), "address": set(), "birth": set()})
        held = records.get(person["key"], [])
        nationality = sorted({r["nationality"] for r in held if r["nationality"]})
        residence = sorted({r["residence"] for r in held if r["residence"]})
        address = sorted({r["address_country"] for r in held if r["address_country"]})
        psc_codes = set()
        for text in nationality + residence:
            psc_codes |= countries_of(text, unmapped)
        list_codes = set()
        for text in entry["nationality"] | entry["address"]:
            list_codes |= countries_of(text, unmapped)
        birth_codes = set()
        for text in entry["birth"]:
            birth_codes |= countries_of(text, unmapped)
        if edge["method"] == "name-vector+dob":
            route = "name vector"
        elif edge["alias_only"]:
            route = "list alias"
        else:
            route = "primary name"
        companies = sorted({r["company"] for r in held})
        rows.append({
            "person": person["name"], "key": person["key"], "list": edge["entry"][0], "entry": edge["entry"][1:],
            "relationship": RELATIONSHIPS[edge["entry"][0]], "list_name": entry["name"], "matched_name": edge["matched_name"],
            "method": edge["method"], "route": route, "nationality": nationality, "residence": residence, "address": address,
            "psc_codes": psc_codes, "list_nationality": sorted(entry["nationality"]), "list_address": sorted(entry["address"]),
            "list_codes": list_codes, "birth_codes": birth_codes, "class": classify(psc_codes, list_codes),
            "records": len(held), "ceased_records": sum(r["ceased"] for r in held),
            "companies": companies, "verdict_companies": [(c, verdicts[c]) for c in companies if c in verdicts],
        })
    person_class = {}
    for row in rows:
        classes = person_class.setdefault(row["person"], set())
        classes.add(row["class"])
    def overall(classes):
        if "AGREE" in classes:
            return "AGREE"
        if "CONFLICT" in classes:
            return "CONFLICT"
        return "UNKNOWN"
    ofac_person_class = defaultdict(set)
    for row in rows:
        if row["list"] == "S":
            ofac_person_class[row["person"]].add(row["class"])
    support_companies, owns, listings = support_graph()
    def blockers(excluded_classes):
        chosen = set()
        for owner, matches in listings.items():
            if owner.startswith("C:"):
                chosen.add(owner)
                continue
            dob_matches = [entry for entry, s in matches if s == "dob_match"]
            if not dob_matches:
                continue
            name = owner[2:]
            classes = {r["class"] for r in rows if r["person"] == name and r["list"] == "S" and r["entry"] in dob_matches}
            if classes and classes <= excluded_classes:
                continue
            chosen.add(owner)
        return chosen
    strict = confirmed(owns, blockers(set())) & set(support_companies)
    without_conflict = confirmed(owns, blockers({"CONFLICT"})) & set(support_companies)
    without_unagreed = confirmed(owns, blockers({"CONFLICT", "UNKNOWN"})) & set(support_companies)
    support_person_names = {owner[2:] for owner, matches in listings.items()
                            if owner.startswith("P:") and any(s == "dob_match" for _, s in matches)}
    unmatched_support = sorted(support_person_names - {r["person"] for r in rows if r["list"] == "S"})
    support_ids = {(owner[2:], entry) for owner, matches in listings.items() if owner.startswith("P:")
                   for entry, s in matches if s == "dob_match"}
    row_ids = {(r["person"], r["entry"]) for r in rows if r["list"] == "S"}
    out = []
    out.append("command: python3 scripts/nationality_check.py" + "".join(f" --apply {d.name}" for d in args.apply))
    out.append(NATIONALITY_RULE)
    out.append("measured on the store before the rule: the strict OFAC lines below compare against that store's results/ofac50_counts.txt (103); a person the rule turns into a lead is not named here")
    out.append("question: for each person kept as a dob_match (name and birth month and year agree) against OFAC SDN, the UK list or the EU list, do the countries the PSC register states for them agree with the countries the list states for the listed party?")
    out.append("method:")
    out.append("  persons: the display names marked kept=yes in results/common_name_guard.txt, looked up in data/work/rebuild2/csv/persons.csv (the 8 Dec rebuild); each person's list edges are reconstructed from that build's inputs with the store's own rules: OFAC and UK name edges from listed_as_person.csv and uk_listed_as_person.csv, name-vector+dob edges from person-matching/candidates_*.csv (2 shared tokens, surname shared, best similarity per pair), EU name edges from data/work/eu_sanctions.csv by build_graph.person_normalised; match_strength from person-matching/listed_dobs_*.csv and data/work/eu_births.csv with the rules of scripts/person_matching.py and scripts/add_regimes.py; only dob_match edges are kept. The store itself is not opened.")
    out.append("  PSC side: every individual PSC record (current and ceased) in the 33 parts of data/raw/psc_snapshot_2026-12-01 whose build_graph.person_key (name, birth year, birth month) equals the person's key; nationality and country_of_residence are compared; the service address country is shown only (it is a correspondence address, mostly blank or UK).")
    out.append("  list side: OFAC sdn.csv remarks 'nationality X' and 'citizen X' plus add.csv address countries; UK-Sanctions-List.xml Nationality (including passport nationality) and AddressCountry; EU eu_fsf.xml citizenship and address countryIso2Code; place of birth is shown only.")
    out.append("  country names and nationality adjectives are folded to ISO 3166 alpha-2 codes by the table in this script (England, Wales, Scotland, Northern Ireland, British -> GB; Hong Kong and Macau kept separate from CN; the register's 'Dominican' -> DM Dominica, 'Citizen of the Dominican Republic' -> DO).")
    out.append("  class per person and list entry: AGREE when a PSC nationality or residence code is among the list's nationality, citizenship or address codes; CONFLICT when both sides state codes and share none; UNKNOWN when either side states none.")
    out.append("  route: 'primary name' when the matched normalised name is the list's primary or a non-alias name, 'list alias' when it matched only through an alias, 'name vector' when the edge is name-vector+dob.")
    out.append("  strict OFAC scope: the per-company facts of results/support_set.txt are re-run (6 hops, lower bounds, confirmed at aggregate lo >= 50) with blockers = listed companies plus persons whose OFAC match is dob_match, as in results/ofac50_counts.txt scope company-and-dob-matched-person-blockers; then again with CONFLICT persons removed as blockers.")
    out.append(f"PSC lines streamed: {lines} across {len(PSC_PARTS)} parts")
    out.append(f"kept names in common_name_guard.txt: {len(names)}; person nodes with those names in persons.csv: {len(persons)}")
    out.append(f"persons with a reconstructed dob_match edge: {len(matched_persons)} (common_name_guard.txt: 110)")
    out.append("dob_match edges by relationship: " + ", ".join(f"{k} {v}" for k, v in sorted(by_relationship.items()))
               + " (common_name_guard.txt: EU_LISTED_AS 6, LISTED_AS 85, UK_LISTED_AS 41)")
    out.append(f"persons with at least one PSC record found: {sum(1 for p in matched_persons if records.get(persons[p]['key']))}; PSC records found: {sum(len(v) for v in records.values())}")
    out.append(f"support_set.txt OFAC dob_match (person, SDN id) pairs: {len(support_ids)}; also reconstructed here: {len(support_ids & row_ids)}; support_set dob_match persons not reconstructed: {', '.join(unmatched_support) or 'none'}")
    out.append("")
    out.append("totals by person and list entry (edge):")
    for label, code in (("all lists", None), ("OFAC SDN (LISTED_AS)", "S"), ("UK (UK_LISTED_AS)", "U"), ("EU (EU_LISTED_AS)", "E")):
        counts = Counter(r["class"] for r in rows if code is None or r["list"] == code)
        out.append(f"  {label}: edges {sum(counts.values())}, AGREE {counts['AGREE']}, CONFLICT {counts['CONFLICT']}, UNKNOWN {counts['UNKNOWN']}")
    per_person = Counter(overall(c) for c in person_class.values())
    out.append(f"totals by person (AGREE if any edge agrees, else CONFLICT if any conflicts, else UNKNOWN): persons {len(person_class)}, AGREE {per_person['AGREE']}, CONFLICT {per_person['CONFLICT']}, UNKNOWN {per_person['UNKNOWN']}")
    routes = Counter((r["route"], r["class"]) for r in rows)
    out.append("edges by route and class: " + ", ".join(f"{route}/{cls} {n}" for (route, cls), n in sorted(routes.items())))
    side = Counter("both" if r["psc_codes"] and r["list_codes"] else "PSC none" if not r["psc_codes"] and r["list_codes"] else "list none" if r["psc_codes"] else "neither" for r in rows)
    out.append("UNKNOWN reasons over all edges: " + ", ".join(f"{k} {v}" for k, v in sorted(side.items())))
    conflict_birth = sum(1 for r in rows if r["class"] == "CONFLICT" and r["psc_codes"] & r["birth_codes"])
    out.append(f"CONFLICT edges where a PSC code equals the list's place-of-birth country: {conflict_birth}")
    out.append("")
    out.append("strict OFAC scope (company-and-dob-matched-person-blockers), re-run on the support_set facts:")
    out.append(f"  confirmed blocked companies: {len(strict)} (results/ofac50_counts.txt: 103)")
    out.append(f"  still confirmed with CONFLICT persons removed as blockers: {len(without_conflict & strict)}; resting only on CONFLICT persons: {len(strict - without_conflict)}")
    out.append(f"  still confirmed with CONFLICT and UNKNOWN persons removed as blockers: {len(without_unagreed & strict)}; resting only on persons without an AGREE: {len(strict - without_unagreed)}")
    for label, lost in (("resting only on CONFLICT persons", strict - without_conflict),
                        ("resting only on CONFLICT or UNKNOWN persons", strict - without_unagreed)):
        out.append(f"  companies {label}: {', '.join(sorted(n[2:] for n in lost)) or 'none'}")
    out.append("")
    out.append("CONFLICT edges:")
    for r in sorted((r for r in rows if r["class"] == "CONFLICT"), key=lambda r: (r["list"], r["person"])):
        out.append(f"  {NOT_NAMED} -> {LIST_LABELS[r['list']]} {r['entry']} {r['list_name']} via {r['route']} ({r['matched_name']}); PSC {', '.join(sorted(r['psc_codes']))}; list {', '.join(sorted(r['list_codes']))}")
    out.append("")
    out.append("per person and list entry: PSC name | list id and list name | match method (route, matched name) | PSC nationality; residence; address country | list nationality; address countries | class | PSC records (ceased) | held companies with a verdict in results/four_regime_verdicts.tsv")
    for r in sorted(rows, key=lambda r: ({"CONFLICT": 0, "UNKNOWN": 1, "AGREE": 2}[r["class"]], r["list"], r["person"])):
        held = "; ".join(f"{c} ({v})" for c, v in r["verdict_companies"]) or "none"
        out.append(" | ".join([
            NOT_NAMED if r["class"] == "CONFLICT" else r["person"],
            f"{LIST_LABELS[r['list']]} {r['entry']} {r['list_name']}",
            f"{r['method']} ({r['route']}: {r['matched_name']})",
            f"nat {', '.join(r['nationality']) or '-'}; res {', '.join(r['residence']) or '-'}; addr {', '.join(r['address']) or '-'}",
            f"nat {', '.join(r['list_nationality']) or '-'}; addr {', '.join(r['list_address']) or '-'}",
            r["class"],
            f"{r['records']} ({r['ceased_records']})",
            held,
        ]))
    out.append("")
    out.append("country texts not folded to a code: " + (", ".join(f"{k} {v}" for k, v in unmapped.most_common()) or "none"))
    conflicts = [r for r in rows if r["class"] == "CONFLICT"]
    for database in args.apply:
        marked = apply_guard(database, conflicts)
        out.append(f"applied to {database.name}: CONFLICT edges {len(conflicts)}; nationality_conflict edges now: "
                   + (", ".join(f"{m['relationship']} {m['edges']}" for m in marked) or "none"))
    OUTPUT.write_text("\n".join(out) + "\n")
    print("\n".join(out[:40]))


if __name__ == "__main__":
    main()
