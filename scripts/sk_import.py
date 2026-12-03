import argparse
import gzip
import io
import math
import re
import sys
import time
import urllib.request
from collections import Counter, defaultdict, namedtuple
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import crossborder_common as cb
from build_graph import person_key

ROOT = cb.ROOT
RAW = ROOT / "data/raw/sk"
CSV_DIR = cb.WORK / "csv_sk"
DATABASE = cb.WORK / "linkmap-sk.rl"
COUNTS = ROOT / "results/sk_import_counts.txt"
REGISTER_TSV = cb.WORK / "sk_register.tsv"
BUCKET = "https://frkqbrydxwdp.compat.objectstorage.eu-frankfurt-1.oraclecloud.com/susr-rpo/"
LICENCE = "CC-BY-4.0 (the RPO licence text served in every api.statistics.sk/rpo/v1 answer: 'medzinárodnú verejnú licenciu Creative Commons Attribution License (cc-by) 4.0')"
SKK_TO_EUR = 1 / 30.126
SK_FORMS = ("SPOLOCNOST S RUCENIM OBMEDZENYM", "AKCIOVA SPOLOCNOST", "KOMANDITNA SPOLOCNOST", "VEREJNA OBCHODNA SPOLOCNOST", "DRUZSTVO",
            "S R O", "SRO", "SPOL S R O", "A S", "AS", "K S", "V O S", "J S A")
match_name = cb.name_matcher(SK_FORMS)
NUMBER_PATTERN = r"\d{8}"
MEMBER_TYPES = ("Spoločník", "Komanditista", "Komplementár", "Jediný akcionár")
SOLE_SHAREHOLDER = "Jediný akcionár"
NUMERIC_TO_ISO2 = dict(pair.split(":") for pair in (
    "040:AT 056:BE 100:BG 191:HR 196:CY 203:CZ 208:DK 233:EE 246:FI 250:FR 276:DE 300:GR 348:HU 372:IE 380:IT 428:LV 440:LT 442:LU "
    "470:MT 528:NL 616:PL 620:PT 642:RO 703:SK 705:SI 724:ES 752:SE 826:GB 840:US 756:CH 578:NO 643:RU 804:UA 112:BY 792:TR 156:CN "
    "392:JP 410:KR 344:HK 702:SG 784:AE 376:IL 124:CA 036:AU 554:NZ 092:VG 136:KY 060:BM 591:PA 084:BZ 438:LI 492:MC 674:SM 688:RS "
    "070:BA 499:ME 807:MK 008:AL 498:MD 268:GE 051:AM 031:AZ 398:KZ 860:UZ 356:IN 076:BR 484:MX 710:ZA 818:EG 364:IR 368:IQ 760:SY "
    "422:LB 682:SA 634:QA 414:KW 048:BH 512:OM 352:IS 831:GG 832:JE 833:IM 292:GI 704:VN 764:TH 458:MY 360:ID 608:PH 158:TW 032:AR "
    "152:CL 170:CO 604:PE 862:VE 566:NG 404:KE 012:DZ 504:MA 788:TN 196:CY 850:VI 660:AI 028:AG 052:BB 044:BS 662:LC 670:VC 659:KN "
    "584:MH 480:MU 690:SC 882:WS 548:VU"
).split())
UNKNOWN_COUNTRY = {"898", "999", "000"}
NOT_AN_OWNER = ("Voľný obchodný podiel", "Vlastný obchodný podiel")
Entity = namedtuple("Entity", "number name form terminated deposits members")
TITLE = re.compile(r"\b(ing|mgr|mudr|judr|phdr|rndr|paeddr|mvdr|doc|prof|bc|phd|csc|drsc|mba|ma|msc|bsc|arch|dipl|dr|art|thdr|pharmdr|rsdr)\b\.?", re.I)


def files():
    init = sorted((RAW / "batch-init").glob("init_*.json.gz"))
    snapshot = max(path.name[5:15] for path in init)
    init = [path for path in init if path.name[5:15] == snapshot]
    daily = sorted(path for path in (RAW / "batch-daily").glob("actual_*.json.gz") if path.name[7:17] > snapshot)
    return init, daily


def fetch():
    listing = urllib.request.urlopen(urllib.request.Request(BUCKET, headers={"User-Agent": "linkmap"}), timeout=60).read().decode()
    keys = re.findall(r"<Key>([^<]+\.json\.gz)</Key>", listing)
    sizes = dict(zip(re.findall(r"<Key>([^<]+)</Key>", listing), map(int, re.findall(r"<Size>(\d+)</Size>", listing))))
    newest_init = sorted({k.split("/")[1][5:15] for k in keys if k.startswith("batch-init/")})[-1]
    wanted = [k for k in keys if (k.startswith("batch-init/") and newest_init in k) or (k.startswith("batch-daily/") and k[19:29] > newest_init)]
    for key in wanted:
        path = RAW / key
        path.parent.mkdir(parents=True, exist_ok=True)
        if not path.exists() or path.stat().st_size != sizes.get(key):
            with urllib.request.urlopen(urllib.request.Request(BUCKET + key, headers={"User-Agent": "linkmap"}), timeout=3600) as response:
                path.write_bytes(response.read())
    return newest_init


def current(items, today):
    return [item for item in items or [] if not item.get("validTo") or item["validTo"] >= today]


def latest(items, today, field="value"):
    alive = current(items, today)
    return (alive[-1] if alive else (items or [{}])[-1]).get(field) if items else None


def clean_person(name):
    return " ".join(TITLE.sub(" ", (name or "").replace(",", " ")).split())


def party_name(item):
    if item.get("personName"):
        person = item["personName"]
        given = " ".join(person.get("givenNames") or [])
        family = " ".join(person.get("familyNames") or [])
        return ("P", " ".join(f"{given} {family}".split()) or clean_person(person.get("formatedName")))
    return ("C", " ".join((item.get("fullName") or "").split()))


def country_of(address):
    code = ((address or {}).get("country") or {}).get("code") or ""
    return "" if code in UNKNOWN_COUNTRY else NUMERIC_TO_ISO2.get(code.zfill(3), f"N{code}" if code else "")


def compact(record, today):
    number = latest(record.get("identifiers"), today)
    names = record.get("fullNames") or []
    name = latest(names, today) or ""
    form = latest(record.get("legalForms"), today) or {}
    terminated = bool(record.get("termination")) and record["termination"] <= today
    deposits = []
    for deposit in current(record.get("deposits"), today):
        kind, holder = party_name(deposit)
        amount = float(deposit.get("amount") or 0) * (SKK_TO_EUR if (deposit.get("currency") or {}).get("code") == "SKK" else 1)
        deposits.append((kind, holder, amount, deposit.get("validFrom") or ""))
    members = []
    for stake in current(record.get("stakeholders"), today):
        kind_text = (stake.get("stakeholderType") or {}).get("value") or ""
        if not kind_text.startswith(MEMBER_TYPES):
            continue
        kind, holder = party_name(stake)
        address = stake.get("address") or {}
        municipality = ((address.get("municipality") or {}).get("value")) or ""
        members.append((kind, holder, stake.get("identifier") or "", country_of(address), municipality, kind_text.strip(), stake.get("validFrom") or ""))
    return Entity(number, name, form.get("value") if isinstance(form, dict) else "", terminated, tuple(deposits), tuple(members))


def records(path):
    with gzip.open(path, "rt", encoding="utf-8") as handle:
        yield from cb.json_array_objects(handle)


def load(stats):
    init, daily = files()
    entities = {}
    for path in init:
        today = path.name[5:15]
        for record in records(path):
            entities[record["id"]] = compact(record, today)
            stats["init_records"] += 1
    for path in daily:
        today = path.name[7:17]
        for record in records(path):
            entities[record["id"]] = compact(record, today)
            stats["daily_records_applied"] += 1
    return entities, init, daily


def key_of(kind, name):
    return (kind, match_name(name) if kind == "C" else cb.fold(clean_person(name)).casefold())


def build_ownership(entities, stats):
    registry = {}
    for entity in entities.values():
        if entity.number and re.fullmatch(NUMBER_PATTERN, entity.number):
            known = registry.get(entity.number)
            if known is None or (known["status"] == "terminated" and not entity.terminated):
                registry[entity.number] = {"name": entity.name, "core": entity.name, "status": "terminated" if entity.terminated else "active", "form": entity.form}
    by_name = defaultdict(set)
    for number, entry in registry.items():
        if entry["status"] != "terminated":
            by_name[match_name(entry["name"])].add(number)
    companies = {}
    persons = {}

    def company(number, name="", external=False, jurisdiction="SK", country="SK", foreign_id=""):
        if number not in companies:
            entry = registry.get(number)
            companies[number] = {"name": entry["name"] if entry else name, "core": entry["core"] if entry else name,
                                 "status": entry["status"] if entry else "", "external": external or entry is None,
                                 "jurisdiction": jurisdiction, "country": country, "foreign_id": foreign_id}
        return number

    def person(name, municipality, country):
        key = person_key(cb.fold(clean_person(name)), "", "") + f"|{cb.fold(municipality).casefold()}"
        persons.setdefault(key, {"name": clean_person(name), "year": None, "month": None, "nationality": "", "residence": country})
        return key

    owns = []
    for entity in entities.values():
        owned = entity.number
        if entity.terminated or not owned or not re.fullmatch(NUMBER_PATTERN, owned):
            continue
        members = {key_of(kind, holder): (kind, holder, ident, country, municipality, kind_text, since)
                   for kind, holder, ident, country, municipality, kind_text, since in entity.members}
        holdings = defaultdict(float)
        since = {}
        for kind, holder, amount, valid_from in entity.deposits:
            if not holder.strip() or holder.startswith(NOT_AN_OWNER):
                stats["unassigned_share_rows_skipped"] += 1
                continue
            holdings[key_of(kind, holder)] += amount
            since[key_of(kind, holder)] = valid_from
        total = sum(holdings.values())
        basis = "deposit"
        if total <= 0:
            sole = [m for m in entity.members if m[5].startswith(SOLE_SHAREHOLDER)]
            if len(sole) == 1:
                holdings = {key_of(sole[0][0], sole[0][1]): 1.0}
                since = {key_of(sole[0][0], sole[0][1]): sole[0][6]}
                total = 1.0
                basis = "sole shareholder"
                stats["companies_with_sole_shareholder_edge"] += 1
            else:
                if entity.members:
                    stats["companies_with_members_but_no_deposits"] += 1
                continue
        company(owned)
        stats[f"companies_with_owners_basis_{basis.replace(' ', '_')}"] += 1
        for key, amount in holdings.items():
            member = members.get(key)
            stats["deposits_matched_to_a_member"] += member is not None
            stats["deposits_without_a_member_row"] += member is None
            kind, holder = key[0], (member[1] if member else key[1])
            ident, country, municipality = (member[2], member[3], member[4]) if member else ("", "", "")
            if kind == "P":
                owner = ("P", person(holder, municipality, country))
            elif re.fullmatch(NUMBER_PATTERN, ident or "") and (country == "SK" or (country == "" and ident in registry)):
                owner = ("C", company(ident, holder))
                stats["slovak_owner_rows_by_number"] += 1
            elif country == "SK" and len(by_name.get(match_name(holder), ())) == 1:
                owner = ("C", company(next(iter(by_name[match_name(holder)])), holder))
                stats["slovak_owner_rows_by_unique_register_name"] += 1
            elif country == "SK":
                number = cb.foreign_number("SKU", lambda text: text, match_name(holder))
                owner = ("C", company(number, holder, True))
                stats["slovak_owner_rows_unresolved"] += 1
            else:
                foreign_id = ident if ident and ident != "Neuvedené" else ""
                number = cb.foreign_number("SKX", lambda text: text, f"{country}|{foreign_id or match_name(holder)}")
                owner = ("C", company(number, holder, True, "foreign", country, foreign_id))
                stats["foreign_owner_rows_with_foreign_code"] += bool(foreign_id)
                stats["foreign_owner_rows_without_code"] += not foreign_id
            if owner == ("C", owned):
                continue
            pct = min(100.0, 100.0 * amount / total)
            owns.append((owner[0], owner[1], owned, round(pct, 4), math.floor(pct + 1e-9), math.ceil(pct - 1e-9), since.get(key, ""), basis))
    merged = {}
    for kind, owner, owned, pct, lo, hi, date, basis in owns:
        item = merged.get((kind, owner, owned))
        if item:
            pct = min(100.0, item[3] + pct)
            stats["owner_rows_merged_same_owner_same_company"] += 1
        merged[(kind, owner, owned)] = (kind, owner, owned, round(pct, 4), math.floor(pct + 1e-9), math.ceil(pct - 1e-9), date, basis)
    return registry, companies, persons, list(merged.values())


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--database", type=Path, default=DATABASE)
    parser.add_argument("--offline", action="store_true")
    args = parser.parse_args()
    started = time.time()
    stats = Counter()
    newest_init = None if args.offline else fetch()
    entities, init, daily = load(stats)
    stats["entities_after_daily_updates"] = len(entities)
    registry, companies, persons, owns = build_ownership(entities, stats)
    del entities
    stats["register_numbers"] = len(registry)
    with REGISTER_TSV.open("w", encoding="utf-8") as sink:
        sink.write("number\tname\tstatus\tform\n")
        for number, entry in sorted(registry.items()):
            sink.write(f"{number}\t{entry['name']}\t{entry['status']}\t{entry['form']}\n")
    exact, parsed, summary, edge_counts = cb.build_store(args.database, CSV_DIR, companies, persons, owns, [], registry, stats,
                                                        match_name, "Slovakia", "SK", NUMBER_PATTERN)
    provenance = {"RPO bulk export": {"url": BUCKET, "licence": LICENCE, "init_snapshot": newest_init or init[0].name[5:15],
                                      "init_files": len(init), "init_bytes": sum(p.stat().st_size for p in init),
                                      "daily_files": len(daily), "daily_first": daily[0].name[7:17] if daily else "", "daily_last": daily[-1].name[7:17] if daily else "",
                                      "daily_bytes": sum(p.stat().st_size for p in daily)}}
    lines = cb.report_lines(args.database, provenance, summary, owns, parsed, exact, edge_counts, stats, "Slovak")
    lines.insert(0, "command: python3 scripts/sk_import.py")
    if args.database == DATABASE:
        lines.append(cb.publish(args.database, "sk"))
    lines.append(f"seconds: {time.time() - started:.0f}")
    COUNTS.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
