import argparse
import glob
import json
import os
import shutil
import subprocess
import sys
import tempfile
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_graph

os.environ.setdefault("RELATE_MAX_ROWS", "0")

ROOT = Path(__file__).resolve().parent.parent
RELATE = os.environ.get("RELATE", "relate")
BIRTH_SPAN_MONTHS = 600
CHANCE_LIMIT = 0.01
RELATIONSHIPS = ("LISTED_AS", "UK_LISTED_AS", "EU_LISTED_AS", "UN_LISTED_AS")


def relate(database, statement, parameters=None, write=False):
    command = [RELATE, "--database", str(database), "--mode", "jsonl", "--timeout", "600000"]
    if not write:
        command.append("--read-only")
    for name, value in (parameters or {}).items():
        command += ["--param", f"{name}={json.dumps(value)}"]
    result = subprocess.run(command + [statement], check=True, capture_output=True, text=True)
    return [json.loads(line) for line in result.stdout.splitlines() if line.startswith("{") and '"timings"' not in line]


def chance(others):
    return 1 - (1 - 1 / BIRTH_SPAN_MONTHS) ** others


def name_holders(parts, names):
    births = defaultdict(set)
    for row in build_graph.rows(parts):
        if row["kind"] != "I":
            continue
        normalised = build_graph.person_normalised(row["name"])
        if normalised in names:
            births[normalised].add((row["birth_year"], row["birth_month"]))
    return births


NAME_LEAD_RULE = ("name lead rule: every person list match without birth month and year agreement (name_only or common_name) gets name_lead = true; "
                  "no sanctions statement counts a name lead as a listed party, so a company held only through one gets no verdict, and the memo shows the lead to review")


def mark_name_leads(database):
    relate(database, "MATCH (:Person)-[l]->() WHERE l.match_strength IS NOT NULL SET l.name_lead = l.match_strength <> 'dob_match'", write=True)
    return relate(database, "MATCH (:Person)-[l]->() WHERE l.match_strength IS NOT NULL "
                            "RETURN type(l) AS relationship, l.match_strength AS strength, l.name_lead AS name_lead, count(*) AS edges "
                            "ORDER BY relationship, strength")


def lead_lines(leads):
    return [NAME_LEAD_RULE, "person list edges by relationship, strength and name_lead:"] + [
        f"  {row['relationship']} {row['strength']} name_lead={str(row['name_lead']).lower()}: {row['edges']}" for row in leads]


def replace_with_compact(copy, database, work):
    compact = work / "compact.rl"
    subprocess.run([RELATE, "clone", str(copy), str(compact)], check=True, capture_output=True)
    shutil.move(compact, database)
    shutil.rmtree(work)


def name_leads_only(database, output):
    work = Path(tempfile.mkdtemp(dir=ROOT / "data" / "work"))
    copy = work / "guard.rl"
    shutil.copyfile(database, copy)
    leads = mark_name_leads(copy)
    replace_with_compact(copy, database, work)
    lines = [f"command: python3 scripts/common_name_guard.py --name-lead-only --database {database.name}"] + lead_lines(leads)
    output.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--database", type=Path, default=ROOT / "linkmap.rl")
    parser.add_argument("--parts", default=str(ROOT / "data" / "work" / "psc_1201" / "psc_[0-9]*.tsv"))
    parser.add_argument("--output", type=Path, default=ROOT / "results" / "common_name_guard.txt")
    parser.add_argument("--name-lead-only", action="store_true")
    args = parser.parse_args()
    if args.name_lead_only:
        name_leads_only(args.database, args.output)
        return
    work = Path(tempfile.mkdtemp(dir=ROOT / "data" / "work"))
    copy = work / "guard.rl"
    shutil.copyfile(args.database, copy)
    matched = relate(copy, "MATCH (p:Person)-[l]->(s) WHERE l.match_strength IN ['dob_match', 'common_name'] "
                           "RETURN DISTINCT p.key AS key, p.name AS name")
    relate(copy, "MATCH (:Person)-[l]->() WHERE l.match_strength = 'common_name' SET l.match_strength = 'dob_match'", write=True)
    names = {build_graph.person_normalised(row["name"]): row for row in matched}
    births = name_holders(sorted(glob.glob(args.parts)), set(names))
    rows = []
    for normalised, person in names.items():
        holders = max(1, len(births[normalised]))
        rows.append((holders, chance(holders - 1), person["name"], person["key"]))
    rows.sort(key=lambda row: (-row[0], row[2]))
    common = [row for row in rows if row[1] >= CHANCE_LIMIT]
    relate(copy, "UNWIND $rows AS row MATCH (p:Person {key: row.key})-[l]->() WHERE l.match_strength = 'dob_match' "
                 "SET l.match_strength = 'common_name', l.name_holders = row.holders",
           {"rows": [{"key": key, "holders": holders} for holders, _, _, key in common]}, write=True)
    leads = mark_name_leads(copy)
    replace_with_compact(copy, args.database, work)
    lines = ["command: python3 scripts/common_name_guard.py",
             "rule: a person matched to a list entry on name and birth month and year (dob_match) stays a match only when the chance that "
             f"another register person with the same name shares that month is under {CHANCE_LIMIT:.0%}; otherwise the edge becomes "
             "match_strength 'common_name', a name lead that no sanctions statement counts as a listed party",
             f"chance = 1 - (1 - 1/{BIRTH_SPAN_MONTHS})^(holders - 1): births spread evenly over {BIRTH_SPAN_MONTHS // 12} years; "
             "holders = distinct birth months among current individual PSC records with the same normalised name",
             f"persons with a dob_match before the guard: {len(rows)}",
             f"kept as dob_match: {len(rows) - len(common)}",
             f"set to common_name: {len(common)}",
             "a person set to common_name is most likely not the listed party, so this file does not name them",
             *lead_lines(leads),
             "",
             "holders | chance | kept | person"]
    lines += [f"{holders} | {p:.2%} | {'no' if p >= CHANCE_LIMIT else 'yes'} | {'not named: common name' if p >= CHANCE_LIMIT else name}"
              for holders, p, name, _ in rows]
    args.output.write_text("\n".join(lines) + "\n")
    print("\n".join(lines[:7]))


if __name__ == "__main__":
    main()
