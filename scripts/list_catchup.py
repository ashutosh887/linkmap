import csv
import statistics
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REPLAY = ROOT / "results" / "asof_replay.tsv"
OUTPUT = ROOT / "results" / "list_catchup.txt"
SNAPSHOT = date(2026, 12, 1)


def main():
    with REPLAY.open(newline="") as handle:
        rows = list(csv.DictReader(handle, delimiter="\t"))
    never = [row for row in rows if row["status"] == "never named by the UK list"]
    named = [row for row in rows if row["status"] != "never named by the UK list"]
    ages = sorted((SNAPSHOT - date.fromisoformat(row["day"])).days for row in never)
    still = [row for row in never if row["today"] == "owned or controlled today"]
    elsewhere = [row for row in never if row["ofac_listed"] == "True" or row["eu_listed"] == "True"]
    lines = [
        "do the sanctions lists ever name the companies a UK designation reaches through ownership?",
        f"source: {REPLAY.relative_to(ROOT)} (scripts/asof_replay.py: the UK owned-or-controlled test replayed the day before and the day of every UK designation the store matches strongly)",
        f"age: days from the designation date to the register snapshot of {SNAPSHOT.isoformat()}",
        "policy: OFSI does not list a company because a designated person owns or controls it; the asset freeze covers it without a list entry, so only an ownership walk finds it",
        "",
        f"companies owned or controlled from the day of a UK designation, not the day before: {len(rows)}",
        f"named by the UK list on the day or later: {len(named)}",
        f"never named by the UK list: {len(never)}",
        f"never named by the UK list, on the OFAC or EU list by registration number: {len(elsewhere)}",
        f"never named by the UK list and still owned or controlled today: {len(still)}",
        f"never named: median days since the designation: {statistics.median(ages):.0f} ({statistics.median(ages) / 365.25:.1f} years)",
        f"never named: longest days since the designation: {ages[-1]} ({ages[-1] / 365.25:.1f} years), shortest: {ages[0]}",
        f"never named: designated more than a year before the snapshot: {sum(1 for age in ages if age > 365)}",
    ]
    OUTPUT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
