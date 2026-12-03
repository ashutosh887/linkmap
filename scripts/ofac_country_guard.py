import argparse
import csv
import json
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
UK = {"united kingdom", "uk", "england", "scotland", "wales", "northern ireland", "great britain"}
UK_NUMBER = re.compile(r"Company Number ([A-Z0-9]+) \(United Kingdom\)", re.I)
REGISTERED = re.compile(r"(?:Company|Registration|Business Registration|Registered Charity|Commercial Registry) (?:Number|No\.?|ID)[^;()]*\(([^)]+)\)", re.I)


def read_rows(path):
    with path.open(newline="", encoding="latin-1") as handle:
        yield from csv.reader(handle)


def clean(value):
    value = (value or "").strip()
    return "" if value == "-0-" else value


def foreign_entities():
    countries = {}
    for row in read_rows(RAW / "add.csv"):
        if len(row) >= 5 and clean(row[4]):
            countries.setdefault(row[0].strip(), set()).add(clean(row[4]).lower())
    found = {}
    for row in read_rows(RAW / "sdn.csv"):
        if len(row) < 12 or clean(row[2]).lower() == "individual":
            continue
        ent = row[0].strip()
        places = set(countries.get(ent, set()))
        places |= {m.strip().lower() for m in REGISTERED.findall(row[11])}
        if places and not places & UK:
            found[ent] = sorted(places)
    return found


def numbered_entities():
    found = {}
    for row in read_rows(RAW / "sdn.csv"):
        if len(row) >= 12 and clean(row[2]).lower() != "individual":
            numbers = UK_NUMBER.findall(row[11])
            if numbers:
                found[row[0].strip()] = numbers
    return found


def folded(name):
    return " ".join(re.sub(r"[^A-Z0-9 ]", " ", (name or "").upper()).split())


def relate(database, statement, params=None, write=False):
    command = ["relate", "--database", str(database), "--mode", "jsonl", "--timeout", "600000"]
    if not write:
        command.append("--read-only")
    for key, value in (params or {}).items():
        command += ["--param", f"{key}={json.dumps(value)}"]
    result = subprocess.run(command + [statement], check=True, capture_output=True, text=True)
    return [json.loads(line) for line in result.stdout.splitlines() if line.startswith("{")]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--database", type=Path, default=ROOT / "linkmap.rl")
    parser.add_argument("--output", type=Path, default=ROOT / "results" / "ofac_country_guard.txt")
    args = parser.parse_args()
    foreign = foreign_entities()
    numbered = numbered_entities()
    work = Path(tempfile.mkdtemp(dir=ROOT / "data" / "work"))
    copy = work / "guard.rl"
    shutil.copyfile(args.database, copy)
    relate(copy, "MATCH ()-[l:LISTED_AS]->() SET l.country_conflict = false", write=True)
    flagged = relate(copy, "MATCH (c:Company)-[l:LISTED_AS]->(s:Sanctioned) WHERE NOT coalesce(l.exact_id, false) AND NOT coalesce(c.external, false) AND s.sdn_id IN $ids "
                     "SET l.country_conflict = true RETURN c.number AS number, c.name AS name, s.sdn_id AS sdn_id, s.name AS listed",
                     {"ids": sorted(foreign)}, write=True)
    external = relate(copy, "MATCH (c:Company)-[l:LISTED_AS]->(s:Sanctioned) WHERE NOT coalesce(l.exact_id, false) AND coalesce(c.external, false) "
                      "RETURN c.number AS number, c.name AS name, s.sdn_id AS sdn_id, s.name AS listed")
    loose = [row for row in external if folded(row["name"]) != folded(row["listed"])]
    relate(copy, "UNWIND $pairs AS pair MATCH (c:Company {number: pair[0]})-[l:LISTED_AS]->(s:Sanctioned {sdn_id: pair[1]}) SET l.country_conflict = true",
           {"pairs": [[row["number"], row["sdn_id"]] for row in loose]}, write=True)
    other_number = relate(copy, "MATCH (c:Company)-[l:LISTED_AS]->(s:Sanctioned) WHERE NOT coalesce(l.exact_id, false) AND s.sdn_id IN $ids "
                          "SET l.country_conflict = true RETURN c.number AS number, c.name AS name, s.sdn_id AS sdn_id, s.name AS listed",
                          {"ids": sorted(numbered)}, write=True)
    compact = work / "compact.rl"
    subprocess.run(["relate", "clone", str(copy), str(compact)], check=True, capture_output=True)
    shutil.move(compact, args.database)
    shutil.rmtree(work)
    lines = ["command: python3 scripts/ofac_country_guard.py",
             "rule: a company on the UK register (not a foreign owner node) matched to an OFAC SDN entity by name alone is a country conflict when the SDN entry's addresses or quoted registration numbers name only countries other than the United Kingdom; such a match stays in the store as a lead and no longer counts as a strong listing",
             f"SDN entities with only non-UK addresses or registrations: {len(foreign)}",
             f"UK company name matches set to country_conflict: {len(flagged)}",
             "rule for foreign owner nodes (not on the UK register): a name match counts only when the full name, legal form included, equals the list name after case and punctuation are folded",
             f"foreign owner name matches set to country_conflict: {len(loose)} of {len(external)}",
             "rule for list entries quoting a UK company number: a match by name alone is a different company, because the same number would have matched by registration number",
             f"SDN entities quoting a UK company number: {len(numbered)}",
             f"name matches to a different company number set to country_conflict: {len(other_number)}", ""]
    for row in sorted(flagged, key=lambda r: r["number"]):
        lines.append(f"{row['number']}  {row['name']}  matched SDN {row['sdn_id']} {row['listed']}  countries: {', '.join(foreign.get(str(row['sdn_id']), []))}")
    lines += ["", "foreign owner name matches set to country_conflict:"]
    lines += [f"{row['number']}  {row['name']}  matched SDN {row['sdn_id']} {row['listed']}" for row in sorted(loose, key=lambda r: r["number"])]
    lines += ["", "name matches to a different company number:"]
    lines += [f"{row['number']}  {row['name']}  matched SDN {row['sdn_id']} {row['listed']}  listed number: {', '.join(numbered.get(str(row['sdn_id']), []))}" for row in sorted(other_number, key=lambda r: r["number"])]
    args.output.write_text("\n".join(lines) + "\n")
    print("\n".join(lines[:4]))


if __name__ == "__main__":
    main()
