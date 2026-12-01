import csv
import re
import sys
import urllib.request
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SDN_PATH = ROOT / "data/raw/sdn.csv"
ALT_PATH = ROOT / "data/raw/alt.csv"
ALT_URL = "https://sanctionslistservice.ofac.treas.gov/api/publicationpreview/exports/alt.csv"
OUT_PATH = ROOT / "data/work/sanctions.csv"
IDS_PATH = ROOT / "data/work/sanction_ids.csv"
COUNTS_PATH = ROOT / "results/sanctions_counts.txt"
SUFFIXES = {"LTD", "LIMITED", "LLC", "INC", "CO", "CORP", "PLC", "LLP", "GMBH", "SA", "OOO", "JSC"}
TYPE_NAMES = {"-0-": "entity", "individual": "individual"}
UK_NUMBER_LABELS = ("Company Number", "UK Company Number", "Registration Number", "Business Registration Number",
                    "Registration ID", "Commercial Registry Number", "Business Number")
UK_NUMBER_ITEM = re.compile(
    r"^(?:alt\.\s+)?(?P<label>" + "|".join(re.escape(label) for label in UK_NUMBER_LABELS) + r")\s+(?P<number>[A-Za-z0-9]+)\s+\(United Kingdom\)(?:\W.*)?$")


def pad_number(raw):
    value = raw.strip().upper()
    return value.zfill(8) if value.isdigit() else value


def uk_numbers_in_remarks(remarks):
    found = []
    for item in remarks.split(";"):
        match = UK_NUMBER_ITEM.match(item.strip())
        if match:
            found.append((pad_number(match.group("number")), match.group("label")))
    return found


def clean(value):
    value = value.strip()
    return "" if value == "-0-" else value


def normalise(name, kind):
    name = name.strip()
    if kind == "individual" and "," in name:
        last, first = name.split(",", 1)
        name = f"{first.strip()} {last.strip()}"
    name = re.sub(r"[^\w\s]", " ", name.upper().replace(".", ""))
    tokens = name.split()
    kept = [token for token in tokens if token not in SUFFIXES]
    return " ".join(kept or tokens)


def fetch_aliases():
    if not ALT_PATH.exists():
        ALT_PATH.parent.mkdir(parents=True, exist_ok=True)
        request = urllib.request.Request(ALT_URL, headers={"User-Agent": "linkmap"})
        with urllib.request.urlopen(request, timeout=120) as response:
            ALT_PATH.write_bytes(response.read())


def main():
    fetch_aliases()
    parties = {}
    remarks_by_id = {}
    with SDN_PATH.open(newline="", encoding="utf-8", errors="replace") as handle:
        for row in csv.reader(handle, skipinitialspace=True):
            if len(row) < 4:
                continue
            kind = TYPE_NAMES.get(row[2].strip().lower() if row[2].strip() != "-0-" else "-0-")
            if kind is None:
                continue
            parties[row[0].strip()] = (clean(row[1]), kind, clean(row[3]).replace(";", "|"))
            if kind == "entity" and len(row) > 11:
                remarks_by_id[row[0].strip()] = row[11]
    aliases = defaultdict(list)
    with ALT_PATH.open(newline="", encoding="utf-8", errors="replace") as handle:
        for row in csv.reader(handle, skipinitialspace=True):
            if len(row) < 4 or row[0].strip() not in parties:
                continue
            alias = clean(row[3])
            if alias:
                aliases[row[0].strip()].append(alias)
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    COUNTS_PATH.parent.mkdir(parents=True, exist_ok=True)
    rows_per_type = defaultdict(int)
    ids_per_type = defaultdict(set)
    alias_rows = 0
    with OUT_PATH.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["sdn_id", "name", "normalised_name", "type", "programs", "source"])
        for sdn_id, (name, kind, programs) in parties.items():
            names = [(name, "OFAC_SDN")] + [(alias, "OFAC_SDN_ALIAS") for alias in aliases[sdn_id]]
            for text, source in names:
                normalised = normalise(text, kind)
                if not normalised:
                    continue
                writer.writerow([sdn_id, text, normalised, kind, programs, source])
                rows_per_type[kind] += 1
                ids_per_type[kind].add(sdn_id)
                alias_rows += source == "OFAC_SDN_ALIAS"
    id_rows = sorted((sdn_id, number, label) for sdn_id, remarks in remarks_by_id.items()
                     for number, label in uk_numbers_in_remarks(remarks))
    with IDS_PATH.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["sdn_id", "number", "label"])
        writer.writerows(id_rows)
    lines = [f"rows_{kind}={rows_per_type[kind]}" for kind in sorted(rows_per_type)]
    lines += [f"distinct_sdn_ids_{kind}={len(ids_per_type[kind])}" for kind in sorted(ids_per_type)]
    lines += [f"sdn_entries_with_uk_number={len({row[0] for row in id_rows})}", f"sdn_uk_numbers={len(id_rows)}"]
    lines += [f"alias_rows={alias_rows}", f"rows_total={sum(rows_per_type.values())}"]
    COUNTS_PATH.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    sys.exit(main())
