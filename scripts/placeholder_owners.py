import argparse
import csv
import json
import os
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")

sys.path.insert(0, str(Path(__file__).resolve().parent))
from placeholder_numbers import clean, is_placeholder, owner_key

ROOT = Path(__file__).resolve().parent.parent
OWNER_COUNTRIES = ROOT / "data" / "work" / "owner_countries.tsv"
NAMES = ROOT / "data" / "work" / "company_names.csv"
OUTPUT = ROOT / "results" / "placeholder_owners.txt"
RELATE = os.environ.get("RELATE", str(Path.home() / ".local" / "bin" / "relate"))
OWNERS = ("MATCH (c:Company {external: true})\n"
          "OPTIONAL MATCH (c)-[r:OWNS|CONTROLS]->(owned:Company)\n"
          "WITH c, count(DISTINCT owned) AS owned, count(r) AS edges\n"
          "RETURN c.number AS number, c.name AS name, owned, edges")


def pad(raw):
    value = raw.strip().upper()
    return value.zfill(8) if value.isdigit() else value


def relate(database, statement):
    command = [RELATE, "--database", str(database), "--read-only", "--mode", "jsonl", "--timeout", "600000", statement]
    result = subprocess.run(command, check=True, capture_output=True, text=True)
    return [json.loads(line) for line in result.stdout.splitlines() if line.startswith("{")]


def registry_numbers():
    with NAMES.open(newline="") as handle:
        return {row["number"] for row in csv.DictReader(handle)}


def data_lines(registry):
    by_number, by_key = defaultdict(set), defaultdict(set)
    records = 0
    with OWNER_COUNTRIES.open(newline="") as handle:
        for row in csv.DictReader(handle, delimiter="\t"):
            number = pad(row["registration_number"])
            if number in registry:
                continue
            records += 1
            by_number[number].add(clean(row["name"]))
            by_key[owner_key(number, row["name"], row["country"])].add(clean(row["name"]))
    merged_old = {number: names for number, names in by_number.items() if len(names) > 1}
    merged_new = {key: names for key, names in by_key.items() if len(names) > 1}
    top = sorted(merged_old.items(), key=lambda item: (-len(item[1]), item[0]))[:10]
    return [
        f"PSC records of corporate owners with a placeholder registration number (snapshot 2026-12-01, current and ceased, data/work/owner_countries.tsv): {records}",
        f"keyed on the number alone: {len(by_number)} owners, {len(merged_old)} of them merge two or more different names",
        f"keyed on number + name + country of registration: {len(by_key)} owners, {len(merged_new)} merge two or more different names",
        *[f"  number {number!r}: {len(names)} different names under one key" for number, names in top],
    ]


def store_lines(label, database, registry):
    rows = relate(database, OWNERS)
    placeholder = [row for row in rows if row["number"] not in registry and is_placeholder(row["number"].split("~", 1)[0])]
    multi = [row for row in placeholder if row["owned"] > 1]
    top = sorted(placeholder, key=lambda row: (-row["owned"], row["number"]))[:5]
    return [
        f"{label} ({database.name}): external Company nodes {len(rows)}; with a placeholder number {len(placeholder)}; "
        f"of those owning or controlling 2 or more companies {len(multi)}, on {sum(row['edges'] for row in multi)} edges",
        *[f"  {label} largest: {row['number']!r} {row['name']!r} owns or controls {row['owned']} companies" for row in top],
    ]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--before", type=Path, default=ROOT / "linkmap.rl")
    parser.add_argument("--after", type=Path)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    registry = registry_numbers()
    lines = ["placeholder rule (scripts/placeholder_numbers.py): a number not in the Companies House register that has no digit "
             "(N/A, NONE, TBC, ENGLAND, '.'), is all zeros or one digit after zeros (00000000, 00000001), or is a run of 1234... (12345678), and is not a company number in the PSC snapshot either",
             "fix (scripts/build_graph.py, scripts/transfers.py): such an owner is keyed on number + name + country of registration, "
             "e.g. N/A~PLEASINGTON GOLF CLUB~ENGLAND; real numbers stay keyed on the number alone",
             *data_lines(registry), *store_lines("before", args.before, registry)]
    if args.after:
        lines += store_lines("after", args.after, registry)
    args.output.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
