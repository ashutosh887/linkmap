import csv
import json
import subprocess
import sys
import time
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SNAPSHOT = ROOT / "data/raw/psc_snapshot_2026-12-01"
OUT = ROOT / "data/work/crossborder_uk_foreign_corporate_psc.tsv"
UK_NAMES = {"", "UNITED KINGDOM", "ENGLAND", "WALES", "SCOTLAND", "NORTHERN IRELAND", "ENGLAND AND WALES", "ENGLAND & WALES", "UK", "GREAT BRITAIN", "GB", "U.K.", "BRITAIN"}
KIND = "corporate-entity-person-with-significant-control"
COLUMNS = ["company_number", "name", "registration_number", "country_registered", "place_registered", "legal_authority", "legal_form", "address_country", "natures", "notified_on"]


def main():
    started = time.time()
    stats = Counter()
    with OUT.open("w", newline="", encoding="utf-8") as sink:
        writer = csv.writer(sink, delimiter="\t", lineterminator="\n")
        writer.writerow(COLUMNS)
        for archive in sorted(SNAPSHOT.glob("psc-snapshot-*.zip")):
            unzip = subprocess.Popen(["unzip", "-p", str(archive)], stdout=subprocess.PIPE)
            grep = subprocess.Popen(["grep", "-F", KIND], stdin=unzip.stdout, stdout=subprocess.PIPE, text=True)
            for line in grep.stdout:
                record = json.loads(line)
                data = record.get("data") or {}
                if data.get("kind") != KIND:
                    continue
                stats["corporate_psc_rows"] += 1
                if data.get("ceased_on"):
                    stats["corporate_psc_ceased"] += 1
                    continue
                ident = data.get("identification") or {}
                country = (ident.get("country_registered") or "").strip()
                address_country = ((data.get("address") or {}).get("country") or "").strip()
                if country.upper() in UK_NAMES and (ident.get("place_registered") or "").strip().upper() in ("", "COMPANIES HOUSE", "REGISTRAR OF COMPANIES FOR ENGLAND AND WALES", "REGISTRAR OF COMPANIES"):
                    continue
                stats["foreign_or_unclear_corporate_psc_current"] += 1
                writer.writerow([record.get("company_number", ""), data.get("name", ""), (ident.get("registration_number") or "").strip(), country,
                                 (ident.get("place_registered") or "").strip(), (ident.get("legal_authority") or "").strip(), (ident.get("legal_form") or "").strip(),
                                 address_country, "|".join(data.get("natures_of_control") or []), data.get("notified_on", "")])
            grep.wait()
            unzip.wait()
    print(json.dumps(stats), f"seconds {time.time() - started:.0f}", file=sys.stderr)


if __name__ == "__main__":
    main()
