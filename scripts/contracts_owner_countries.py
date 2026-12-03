import csv
import json
import re
import sys
import zipfile
from collections import Counter, defaultdict
from multiprocessing import Pool
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SNAPSHOT = ROOT / "data" / "raw" / "psc_snapshot_2026-12-01"
OUTPUT = ROOT / "data" / "work" / "contracts" / "corporate_owner_countries.tsv"
CORPORATE = "corporate-entity-person-with-significant-control"
UK_WORDS = re.compile(r"\b(england|wales|scotland|northern ireland|united kingdom|uk|u k|great britain|britain|gb|companies house|registrar of companies for england)\b")


def pad_number(raw):
    value = raw.strip().upper()
    return value.zfill(8) if value.isdigit() else value


def place_kind(text):
    words = " ".join(re.sub(r"[^a-z]+", " ", text.lower()).split())
    if not words:
        return "unknown"
    return "uk" if UK_WORDS.search(words) else "outside_uk"


def read_zip(path):
    found = []
    with zipfile.ZipFile(path) as archive:
        for member in archive.namelist():
            with archive.open(member) as handle:
                for line in handle:
                    record = json.loads(line)
                    data = record["data"]
                    if data.get("kind") != CORPORATE:
                        continue
                    identification = data.get("identification") or {}
                    number = pad_number(identification.get("registration_number", ""))
                    if not number:
                        continue
                    place = identification.get("country_registered") or identification.get("place_registered") or ""
                    found.append((number, " ".join(place.split()), " ".join((identification.get("legal_authority") or "").split())))
    return found


def main():
    parts = sorted(SNAPSHOT.glob("*.zip"))
    places = defaultdict(Counter)
    with Pool(4) as pool:
        for found in pool.imap_unordered(read_zip, parts):
            for number, place, authority in found:
                places[number][(place, authority)] += 1
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    kinds = Counter()
    with OUTPUT.open("w", newline="") as handle:
        writer = csv.writer(handle, delimiter="\t", lineterminator="\n")
        writer.writerow(["registration_number", "place_registered", "legal_authority", "records", "kind"])
        for number in sorted(places):
            (place, authority), records = places[number].most_common(1)[0]
            kind = place_kind(f"{place} {authority}") if place_kind(place) == "unknown" else place_kind(place)
            kinds[kind] += 1
            writer.writerow([number, place, authority, sum(places[number].values()), kind])
    print(f"wrote {OUTPUT.relative_to(ROOT)}: {len(places)} registration numbers from {len(parts)} zips; kinds {dict(kinds)}")


if __name__ == "__main__":
    sys.exit(main())
