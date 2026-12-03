import csv
import json
import sys
import zipfile
from multiprocessing import Pool
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from placeholder_numbers import is_placeholder

ROOT = Path(__file__).resolve().parent.parent
SNAPSHOT = ROOT / "data" / "raw" / "psc_snapshot_2026-12-01"
OUTPUT = ROOT / "data" / "work" / "owner_countries.tsv"
CORPORATE = "corporate-entity-person-with-significant-control"
COLUMNS = ["company_number", "name", "registration_number", "country"]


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
                    number = identification.get("registration_number", "")
                    if not number.strip() or not is_placeholder(number):
                        continue
                    country = identification.get("country_registered") or identification.get("place_registered") or ""
                    found.append((record["company_number"], data.get("name", "").replace("\t", " "), number, country.strip()))
    return found


def main():
    parts = sorted(SNAPSHOT.glob("*.zip"))
    rows = set()
    with Pool(8) as pool:
        for found in pool.imap_unordered(read_zip, parts):
            rows.update(found)
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    with OUTPUT.open("w", newline="") as handle:
        writer = csv.writer(handle, delimiter="\t", lineterminator="\n")
        writer.writerow(COLUMNS)
        writer.writerows(sorted(rows))
    print(f"wrote {OUTPUT.relative_to(ROOT)}: {len(rows)} placeholder-number corporate owner records from {len(parts)} zips")


if __name__ == "__main__":
    main()
