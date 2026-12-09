import argparse
import glob
import csv
import json
import shutil
import subprocess
import sys
import tempfile
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_graph as bg
import common_name_guard as cg
import person_matching as pm
import nationality_check as nc
from nationality_check import replace_with_compact

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / "data" / "work"
OUTPUT = ROOT / "results" / "middle_name_match.txt"
RELATE = bg.RELATE
METHOD = "outer-name+dob"
LISTS = (
    ("LISTED_AS", "Sanctioned", "sdn_id", WORK / "sanctions.csv", "OFAC SDN"),
    ("UK_LISTED_AS", "UKDesignated", "uk_id", WORK / "uk_sanctions.csv", "UK Sanctions List"),
    ("EU_LISTED_AS", "EUDesignated", "list_id", WORK / "eu_sanctions.csv", "EU consolidated list"),
)
RULE = ("middle-name rule: a UK person whose name has at least two tokens, equal to the first and last tokens of a longer listed "
        "individual name and a strict subset of its tokens (DELYAN PEEVSKI and DELYAN SLAVCHEV PEEVSKI), is matched to that entry only "
        "when the entry gives a precise birth date (day or month) and the PSC birth month and year fall inside it; the edge carries "
        f"method '{METHOD}' and match_strength 'dob_match', or 'nationality_conflict' (a lead) when the PSC nationality and residence share "
        "no country with the list entry, as scripts/nationality_check.py rules; scripts/common_name_guard.py then runs over it like any other match")


def relate(database, statement, parameters=None, write=False):
    command = [RELATE, "--database", str(database), "--mode", "jsonl", "--max-rows", "0", "--timeout", "600000"]
    if not write:
        command.append("--read-only")
    for name, value in (parameters or {}).items():
        command += ["--param", f"{name}={json.dumps(value)}"]
    result = subprocess.run(command + [statement], check=True, capture_output=True, text=True)
    return [json.loads(line) for line in result.stdout.splitlines() if line.startswith("{") and '"timings"' not in line]


def list_entries():
    dobs = {"LISTED_AS": pm.load_sdn_individual_dobs(), "UK_LISTED_AS": pm.load_uk_individual_dobs(), "EU_LISTED_AS": bg.load_eu_individual_dobs()}
    by_outer = defaultdict(list)
    for relationship, label, id_column, path, list_name in LISTS:
        with open(path, newline="", encoding="utf-8") as handle:
            for row in csv.DictReader(handle):
                name = row["normalised_name"]
                if row["type"] != "individual" or len(name.split()) < 3:
                    continue
                precise = [(first, last) for first, last, flag in (d for d in dobs[relationship].get(row[id_column], []) if len(d) == 3) if flag]
                if precise:
                    by_outer[bg.outer_tokens(name)].append({"relationship": relationship, "label": label, "id_column": id_column,
                                                            "id": row[id_column], "name": name, "alias_only": row["source"].endswith("ALIAS"),
                                                            "precise": precise, "list": list_name})
    return by_outer


def persons(database):
    return relate(database, "MATCH (p:Person) WHERE p.birth_year IS NOT NULL AND p.birth_month IS NOT NULL "
                            "OPTIONAL MATCH (p)-[l:LISTED_AS|UK_LISTED_AS|EU_LISTED_AS]->(s) "
                            "RETURN p.key AS key, p.name AS name, p.birth_year AS year, p.birth_month AS month, "
                            "collect(type(l) + ':' + coalesce(s.sdn_id, s.uk_id, s.list_id, '')) AS listed")


def candidates(people, by_outer):
    found = []
    for person in people:
        normalised = bg.person_normalised(person["name"])
        tokens = normalised.split()
        if len(tokens) < 2:
            continue
        born = pm.month_index(int(person["year"]), int(person["month"]))
        held = set(person["listed"])
        hits = [entry for entry in by_outer.get(bg.outer_tokens(normalised), [])
                if set(tokens) < set(entry["name"].split()) and any(first <= born <= last for first, last in entry["precise"])
                and f"{entry['relationship']}:{entry['id']}" not in held]
        per_list = defaultdict(dict)
        for entry in hits:
            per_list[entry["relationship"]].setdefault(entry["id"], entry)
        for relationship, entries in per_list.items():
            for entry in entries.values():
                found.append({"key": person["key"], "person": normalised, "relationship": relationship, "label": entry["label"],
                              "id_column": entry["id_column"], "id": entry["id"], "name": entry["name"], "alias_only": entry["alias_only"],
                              "candidates": len(entries), "list": entry["list"]})
    return found


def nationality(found):
    records, _ = nc.scan_psc({f["key"] for f in found})
    entries = {"LISTED_AS": nc.ofac_entries({f["id"] for f in found if f["relationship"] == "LISTED_AS"}),
               "UK_LISTED_AS": nc.uk_entries({f["id"] for f in found if f["relationship"] == "UK_LISTED_AS"}),
               "EU_LISTED_AS": nc.eu_entries({f["id"] for f in found if f["relationship"] == "EU_LISTED_AS"})}
    unmapped = defaultdict(int)
    for f in found:
        held = records.get(f["key"], [])
        psc_codes = set()
        for text in {r["nationality"] for r in held} | {r["residence"] for r in held}:
            psc_codes |= nc.countries_of(text, unmapped)
        entry = entries[f["relationship"]].get(f["id"], {"nationality": set(), "address": set()})
        list_codes = set()
        for text in entry["nationality"] | entry["address"]:
            list_codes |= nc.countries_of(text, unmapped)
        f["nationality"] = nc.classify(psc_codes, list_codes)


def common_names(found, parts):
    names = {f["person"] for f in found}
    births = cg.name_holders(sorted(glob.glob(parts)), names)
    for f in found:
        holders = max(1, len(births[f["person"]]))
        f["common"] = cg.chance(holders - 1) >= cg.CHANCE_LIMIT


def strength_of(f):
    if f["nationality"] == "CONFLICT":
        return "nationality_conflict"
    return "common_name" if f["common"] else "dob_match"


def companies_of(database, keys):
    rows = relate(database, "UNWIND $keys AS key MATCH (p:Person {key: key})-[r:OWNS|CONTROLS]->(c:Company) "
                            "RETURN key, c.number AS number, type(r) AS relationship, r.shares_hi AS hi, r.appoints AS appoints",
                  {"keys": sorted(keys)})
    owned = defaultdict(list)
    for row in rows:
        owned[row["key"]].append(row)
    return owned


def apply(database, found):
    work = Path(tempfile.mkdtemp(dir=WORK))
    copy = work / "middle.rl"
    shutil.copyfile(database, copy)
    for relationship, label, id_column, _, _ in LISTS:
        rows = [{"key": f["key"], "id": f["id"], "name": f["name"], "alias_only": f["alias_only"], "candidates": f["candidates"],
                 "strength": strength_of(f), "lead": strength_of(f) != "dob_match"}
                for f in found if f["relationship"] == relationship]
        if rows:
            relate(copy, f"UNWIND $rows AS row MATCH (p:Person {{key: row.key}}) MATCH (s:{label} {{{id_column}: row.id}}) "
                         f"CREATE (p)-[:{relationship} {{method: '{METHOD}', normalised_name: row.name, confidence: 'medium', "
                         "candidates: row.candidates, alias_only: row.alias_only, exact_id: false, match_strength: row.strength, "
                         "name_lead: row.lead, country_conflict: false}]->(s)", {"rows": rows}, write=True)
    made = relate(copy, f"MATCH (:Person)-[l]->() WHERE l.method = '{METHOD}' RETURN type(l) AS relationship, count(*) AS edges ORDER BY relationship")
    replace_with_compact(copy, database, work)
    return made


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--database", type=Path, default=ROOT / "linkmap.rl")
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--output", type=Path, default=OUTPUT)
    parser.add_argument("--parts", default=str(WORK / "psc_1201" / "psc_[0-9]*.tsv"))
    args = parser.parse_args()
    by_outer = list_entries()
    people = persons(args.database)
    found = candidates(people, by_outer)
    owned = companies_of(args.database, {f["key"] for f in found})
    nationality(found)
    common_names(found, args.parts)
    per_list = defaultdict(int)
    for f in found:
        per_list[f["list"]] += 1
    out = ["MIDDLE NAME: UK persons matched to a longer listed name only through first and last name, gated on a precise list birth date",
           f"run: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M:%S')} UTC; script scripts/middle_name_match.py{' --apply' if args.apply else ''}; database {args.database.name}",
           RULE,
           f"persons with a birth month and year in the store: {len(people)}",
           f"new list edges: {len(found)} ({', '.join(f'{name} {per_list[name]}' for _, _, _, _, name in LISTS)})",
           f"persons gaining an edge: {len({f['key'] for f in found})}",
           f"companies those persons hold a PSC stake or right in: {len({row['number'] for rows in owned.values() for row in rows})}",
           f"  of which more than 50% (band top above 50) or board appointment: {len({row['number'] for rows in owned.values() for row in rows if (row['hi'] or 0) > 50 or row['appoints'] == 1})}",
           "strength after the guards: " + ", ".join(f"{k} {v}" for k, v in sorted(Counter(strength_of(f) for f in found).items())),
           f"companies held more than 50% or with board rights by a person whose edge stays dob_match: {len({row['number'] for f in found if strength_of(f) == 'dob_match' for row in owned.get(f['key'], []) if (row['hi'] or 0) > 50 or row['appoints'] == 1})}",
           "nationality against the list entry: " + ", ".join(f"{k} {v}" for k, v in sorted(Counter(f["nationality"] for f in found).items())),
           "",
           "edges (listed entry; list; companies, band top, board right): persons are named only through the list entry they match, which is public"]
    out.append("edges set aside as leads (nationality conflict or common name) are counted above and not listed: the UK person is most likely not the listed party")
    for f in sorted((f for f in found if strength_of(f) == "dob_match"), key=lambda f: (f["list"], f["name"])):
        held = owned.get(f["key"], [])
        out.append(f"  {f['name']} ({f['list']} {f['id']}{', alias' if f['alias_only'] else ''}; candidates {f['candidates']}; nationality {f['nationality']}): "
                   + ", ".join(f"{row['number']} {row['hi'] if row['hi'] is not None else 'control'}{' board' if row['appoints'] == 1 else ''}" for row in held))
    if args.apply:
        made = apply(args.database, found)
        out.append("")
        out.append("applied; method edges in the store now: " + ", ".join(f"{row['relationship']} {row['edges']}" for row in made))
    args.output.write_text("\n".join(out) + "\n")
    print("\n".join(out))


if __name__ == "__main__":
    main()
