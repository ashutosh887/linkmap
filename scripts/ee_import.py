import argparse
import csv
import io
import math
import sys
import time
import urllib.request
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import crossborder_common as cb
from build_graph import person_key

ROOT = cb.ROOT
RAW = ROOT / "data/raw/ee"
CSV_DIR = cb.WORK / "csv_ee"
DATABASE = cb.WORK / "linkmap-ee.rl"
COUNTS = ROOT / "results/ee_import_counts.txt"
BASE = "https://avaandmed.ariregister.rik.ee/sites/default/files/avaandmed/"
LICENCE = "CC-BY-4.0 (https://creativecommons.org/licenses/by/4.0/legalcode, linked from https://avaandmed.ariregister.rik.ee/en/downloading-open-data)"
FILES = {
    "shareholders": "ettevotja_rekvisiidid__osanikud.json.zip",
    "beneficial_owners": "ettevotja_rekvisiidid__kasusaajad.json.zip",
    "register": "ettevotja_rekvisiidid__lihtandmed.csv.zip",
}
EE_FORMS = ("OSAUHING", "AKTSIASELTS", "TULUNDUSUHISTU", "MITTETULUNDUSUHING", "USALDUSUHING", "TAISUHING", "SIHTASUTUS", "OU", "AS", "TU", "MTU", "UU", "TUH", "SA")
match_name = cb.name_matcher(EE_FORMS)
STATUS = {"R": "active", "L": "liquidation", "N": "bankruptcy"}
JOINT = {"Y", "KY"}
NUMBER_PATTERN = r"[1789]\d{7}"


def fetch():
    RAW.mkdir(parents=True, exist_ok=True)
    provenance = {}
    for role, name in FILES.items():
        path = RAW / name
        modified = ""
        try:
            with urllib.request.urlopen(urllib.request.Request(BASE + name, method="HEAD", headers={"User-Agent": "linkmap"}), timeout=60) as response:
                modified = response.headers.get("Last-Modified", "")
                size = int(response.headers.get("Content-Length") or 0)
            if not path.exists() or (size and path.stat().st_size != size):
                with urllib.request.urlopen(urllib.request.Request(BASE + name, headers={"User-Agent": "linkmap"}), timeout=1800) as response:
                    path.write_bytes(response.read())
        except OSError as error:
            if not path.exists():
                raise
            modified = f"unknown (offline: {error})"
        with zipfile.ZipFile(path) as archive:
            inner = archive.infolist()[0]
        provenance[name] = {"url": BASE + name, "licence": LICENCE, "served_last_modified": modified, "inner_file_date": f"{inner.date_time[0]:04d}-{inner.date_time[1]:02d}-{inner.date_time[2]:02d}",
                            "bytes": path.stat().st_size, "sha256": cb.sha256(path)}
    return provenance


def records(role):
    with zipfile.ZipFile(RAW / FILES[role]) as archive:
        with archive.open(archive.namelist()[0]) as raw:
            yield from cb.json_array_objects(io.TextIOWrapper(raw, encoding="utf-8"))


def load_register():
    registry = {}
    with zipfile.ZipFile(RAW / FILES["register"]) as archive:
        with archive.open(archive.namelist()[0]) as raw:
            for row in csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8-sig"), delimiter=";"):
                registry[row["ariregistri_kood"]] = {"name": row["nimi"], "core": row["nimi"], "status": STATUS.get(row["ettevotja_staatus"], row["ettevotja_staatus"]),
                                                     "form": row["ettevotja_oiguslik_vorm"]}
    return registry


def iso2(code):
    return cb.ISO3_TO_ISO2.get(code or "", code or "")


def person_name(first, last):
    first = (first or "").split(":", 1)[-1] if (first or "").startswith(("Ühisomand", "Kaasomand")) else (first or "")
    return " ".join(f"{first} {last or ''}".split())


def build_ownership(registry, stats):
    companies = {}
    persons = {}

    def company(number, name="", external=False, jurisdiction="EE", country="EE", foreign_id=""):
        if number not in companies:
            entry = registry.get(number)
            companies[number] = {"name": entry["name"] if entry else name, "core": entry["core"] if entry else name,
                                 "status": entry["status"] if entry else "", "external": external or entry is None,
                                 "jurisdiction": jurisdiction, "country": country, "foreign_id": foreign_id}
            stats["estonian_codes_not_in_register"] += jurisdiction == "EE" and entry is None
        return number

    def person(name, digest, nationality="", residence=""):
        key = f"EE{digest}" if digest else person_key(name, "", "")
        stats["persons_without_hash"] += not digest
        entry = persons.setdefault(key, {"name": name, "year": None, "month": None, "nationality": nationality, "residence": residence})
        entry["nationality"] = entry["nationality"] or nationality
        entry["residence"] = entry["residence"] or residence
        return key

    owns = []
    for item in records("shareholders"):
        owned = str(item["ariregistri_kood"])
        rows = item["osanikud"]
        if not rows:
            continue
        sizes = [float(r["osaluse_suurus"] or 0) for r in rows]
        stated = [r["osaluse_protsent"] for r in rows]
        total_size = sum(sizes)
        if all(value in (None, "") for value in stated) and total_size <= 0:
            stats["companies_with_no_pct_and_no_size_skipped"] += 1
            continue
        joint = Counter(r["grupp"] for r in rows if r["osaluse_omandiliik"] in JOINT)
        company(owned)
        held = defaultdict(lambda: [0.0, 0.0])
        since = {}
        bases = {}
        for r, size in zip(rows, sizes):
            if r["osaluse_protsent"] not in (None, ""):
                full = float(r["osaluse_protsent"])
            else:
                full = 100.0 * size / total_size if total_size else 0.0
                stats["rows_pct_from_nominal_size"] += 1
            share = full
            if r["osaluse_omandiliik"] in JOINT:
                share = full / max(1, joint[r["grupp"]])
                stats["rows_in_joint_ownership"] += 1
            if r["isiku_tyyp"] == "F":
                owner = ("P", person(person_name(r["eesnimi"], r["nimi_arinimi"]), r["isikukood_hash"], iso2(r["valis_kood_riik"]), iso2(r["aadress_riik"])))
            elif r["isikukood_registrikood"]:
                owner = ("C", company(r["isikukood_registrikood"], r["nimi_arinimi"]))
            else:
                country = iso2(r["valis_kood_riik"] or r["aadress_riik"])
                key = f"{country}|{r['valis_kood']}" if r["valis_kood"] else f"{country}|{match_name(r['nimi_arinimi'])}"
                number = cb.foreign_number("EEX", lambda text: text, key)
                owner = ("C", company(number, r["nimi_arinimi"], True, "foreign", country, r["valis_kood"] or ""))
                stats["foreign_owner_rows_with_foreign_code"] += bool(r["valis_kood"])
                stats["foreign_owner_rows_without_code"] += not r["valis_kood"]
            if owner == ("C", owned):
                continue
            held[owner][0] += share
            held[owner][1] += full
            since[owner] = cb.iso_date(r["algus_kpv"])
            bases[owner] = "joint ownership" if r["osaluse_omandiliik"] in JOINT else "share capital"
        for (kind, owner), (share, ceiling) in held.items():
            pct = min(100.0, share)
            owns.append((kind, owner, owned, round(pct, 4), math.floor(pct + 1e-9), min(100, math.ceil(min(100.0, ceiling) - 1e-9)), since[(kind, owner)], bases[(kind, owner)]))
    bo_edges = []
    for item in records("beneficial_owners"):
        number = str(item["ariregistri_kood"])
        for row in item["kasusaajad"]:
            if row["lopp_kpv"]:
                stats["bo_rows_ended_skipped"] += 1
                continue
            company(number)
            key = person(person_name(row["eesnimi"], row["nimi"]), row["isikukood_hash"], iso2(row["valis_kood_riik"]), iso2(row["aadress_riik"]))
            bo_edges.append((key, number, cb.iso_date(row["algus_kpv"]), row["kontrolli_teostamise_viis_tekstina"] or ""))
    return companies, persons, owns, bo_edges


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--database", type=Path, default=DATABASE)
    args = parser.parse_args()
    started = time.time()
    stats = Counter()
    provenance = fetch()
    registry = load_register()
    stats["register_rows"] = len(registry)
    companies, persons, owns, bo_edges = build_ownership(registry, stats)
    exact, parsed, summary, edge_counts = cb.build_store(args.database, CSV_DIR, companies, persons, owns, bo_edges, registry, stats,
                                                        match_name, "Estonia", "EE", NUMBER_PATTERN)
    lines = cb.report_lines(args.database, provenance, summary, owns, parsed, exact, edge_counts, stats, "Estonian")
    lines.insert(0, "command: python3 scripts/ee_import.py")
    if args.database == DATABASE:
        lines.append(cb.publish(args.database, "ee"))
    lines.append(f"seconds: {time.time() - started:.0f}")
    COUNTS.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
