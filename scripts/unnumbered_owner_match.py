import argparse
import csv
import glob
import shutil
import sys
import tempfile
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_graph as bg
from middle_name_match import relate
from nationality_check import replace_with_compact
from placeholder_numbers import owner_key

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / "data" / "work"
OUTPUT = ROOT / "results" / "unnumbered_owner_match.txt"
METHOD = "exact-normalised-name"
LISTS = (
    ("LISTED_AS", "Sanctioned", "sdn_id", WORK / "sanctions.csv", "OFAC SDN"),
    ("UK_LISTED_AS", "UKDesignated", "uk_id", WORK / "uk_sanctions.csv", "UK Sanctions List"),
    ("EU_LISTED_AS", "EUDesignated", "list_id", WORK / "eu_sanctions.csv", "EU consolidated list"),
)
INTS = ("shares_lo", "shares_hi", "voting_lo", "voting_hi", "appoints", "influence")
RULE = ("unnumbered owner rule: build_graph.py keeps a corporate or legal-person PSC only when it gives a registration number, so a state body "
        "filed with none (the Libyan Investment Authority, a ministry) and the companies it alone owns never enter the store. This step adds such an "
        "owner, keyed like a placeholder owner (number~name~country), only when its normalised name of 2 or more words equals a listed entity's "
        "primary name (not an alias) on the OFAC SDN, UK or EU list, with exactly one candidate on that list: the same strict test the store applies "
        "to company names. It adds the owner's live PSC stake or right, the owned company, and the list edge.")


def entity_index():
    index = defaultdict(lambda: defaultdict(dict))
    for relationship, label, id_column, path, list_name in LISTS:
        with open(path, newline="", encoding="utf-8") as handle:
            for row in csv.DictReader(handle):
                if row["type"] != "individual":
                    index[row["normalised_name"]][relationship][row[id_column]] = row["source"].endswith("ALIAS")
    return index


def matches(parts, index):
    found = []
    for row in bg.rows(parts):
        if row["kind"] not in ("C", "L") or row["registration_number"].strip() or row.get("ceased_on"):
            continue
        normalised = bg.normalise(row["name"], "entity")
        if len(normalised.split()) < 2 or normalised not in index:
            continue
        lists = {relationship: ids for relationship, ids in index[normalised].items() if len(ids) == 1 and not any(ids.values())}
        if lists:
            found.append((row, normalised, lists))
    return found


def apply(database, found, registry):
    work = Path(tempfile.mkdtemp(dir=WORK))
    copy = work / "unnumbered.rl"
    shutil.copyfile(database, copy)
    owners, companies, stakes, listings = {}, {}, defaultdict(list), defaultdict(list)
    for row, normalised, lists in found:
        key = owner_key("", row["name"], "")
        owners[key] = row["name"]
        number = bg.pad_number(row["company_number"])
        name, status = registry.get(number, (None, None))
        companies[number] = {"number": number, "name": name, "external": number not in registry, "status": status}
        stake = {"owner": key, "company": number, "notified_on": row["notified_on"]}
        stake.update({field: int(row[field]) if row[field].strip() else None for field in INTS})
        stakes[bg.relationship_type(row)].append(stake)
        for relationship, ids in lists.items():
            for list_id in ids:
                listings[relationship].append({"owner": key, "id": list_id, "name": normalised})
    relate(copy, "UNWIND $rows AS row MERGE (c:Company {id: 'C' + row.number}) "
                 "ON CREATE SET c.number = row.number, c.name = row.name, c.external = row.external, c.status = row.status",
           {"rows": list(companies.values())}, write=True)
    relate(copy, "UNWIND $rows AS row MERGE (o:Company {id: 'C' + row.key}) ON CREATE SET o.number = row.key, o.name = row.name, o.external = true",
           {"rows": [{"key": key, "name": name} for key, name in owners.items()]}, write=True)
    for kind, rows in stakes.items():
        relate(copy, f"UNWIND $rows AS row MATCH (o:Company {{id: 'C' + row.owner}}), (c:Company {{id: 'C' + row.company}}) "
                     f"CREATE (o)-[:{kind} {{shares_lo: row.shares_lo, shares_hi: row.shares_hi, voting_lo: row.voting_lo, voting_hi: row.voting_hi, "
                     "appoints: row.appoints, influence: row.influence, notified_on: row.notified_on}]->(c)", {"rows": rows}, write=True)
    for relationship, label, id_column, _, _ in LISTS:
        rows = listings.get(relationship)
        if rows:
            relate(copy, f"UNWIND $rows AS row MATCH (o:Company {{id: 'C' + row.owner}}) MATCH (s:{label} {{{id_column}: row.id}}) "
                         f"CREATE (o)-[:{relationship} {{method: '{METHOD}', normalised_name: row.name, confidence: 'medium', candidates: 1, "
                         "alias_only: false, exact_id: false, match_strength: 'name_only', country_conflict: false, unnumbered_owner: true}]->(s)",
                   {"rows": rows}, write=True)
    made = relate(copy, "MATCH (o:Company)-[l]->() WHERE l.unnumbered_owner RETURN o.name AS owner, type(l) AS relationship, count(*) AS edges ORDER BY owner")
    replace_with_compact(copy, database, work)
    return made


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--database", type=Path, default=ROOT / "linkmap.rl")
    parser.add_argument("--parts", default=str(WORK / "psc_1201" / "psc_[0-9]*.tsv"))
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    found = matches(sorted(glob.glob(args.parts)), entity_index())
    with open(bg.NAMES_FILE, newline="") as handle:
        registry = {row["number"]: (row["name"], row["status"]) for row in csv.DictReader(handle)}
    out = ["UNNUMBERED OWNERS: state and corporate owners filed without a registration number, matched to a listed entity's primary name",
           f"run: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M:%S')} UTC; script scripts/unnumbered_owner_match.py{' --apply' if args.apply else ''}; database {args.database.name}",
           RULE,
           f"live PSC rows matched: {len(found)}; owners: {len({n for _, n, _ in found})}; companies: {len({r['company_number'] for r, _, _ in found})}",
           "names whose only list matches are aliases, or with more than one candidate, are left out (a 'MINISTRY OF DEFENCE' alias matched two UK companies owned by the UK's own ministry)",
           "",
           "owner | list entries | company | name on the register snapshot | band | board right"]
    for row, normalised, lists in sorted(found, key=lambda item: (item[1], item[0]["company_number"])):
        number = bg.pad_number(row["company_number"])
        name = registry.get(number, ("not in the register snapshot", ""))[0]
        entries = ", ".join(f"{relationship} {list_id}" for relationship, ids in sorted(lists.items()) for list_id in ids)
        band = f"{row['shares_lo']}-{row['shares_hi']}%" if row["shares_lo"] else "control"
        out.append(f"  {normalised} | {entries} | {number} | {name} | {band} | {'yes' if row['appoints'] == '1' else 'no'}")
    if args.apply:
        made = apply(args.database, found, registry)
        out += ["", "applied: " + ", ".join(f"{r['owner']} {r['relationship']} {r['edges']}" for r in made)]
    args.output.write_text("\n".join(out) + "\n")
    print("\n".join(out))


if __name__ == "__main__":
    main()
