import argparse
import datetime
import json
import os
import statistics
import subprocess
import time
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")

ROOT = Path(__file__).resolve().parent.parent
DATABASE = ROOT / "linkmap.rl"
QUERIES = ROOT / "queries"
OUTPUT = ROOT / "results" / "asof_replay.txt"
TSV = ROOT / "results" / "asof_replay.tsv"
RELATE = os.environ.get("RELATE", str(Path.home() / ".local" / "bin" / "relate"))
STRONG = ("(coalesce(l.exact_id, false) OR (l.candidates = 1 AND (NOT l.alias_only OR l.match_strength = 'dob_match') AND NOT coalesce(l.name_lead, false) "
          "AND size(split(l.normalised_name, ' ')) >= 2))")
DESIGNATED = ("MATCH (party)-[l:UK_LISTED_AS]->(d:UKDesignated) WHERE " + STRONG +
              " AND coalesce(d.designated_on, '') <> '' "
              "RETURN DISTINCT d.designated_on AS designated_on, coalesce(party.name, party.number) AS party, labels(party)[0] AS kind, "
              "coalesce(party.number, '') AS number ORDER BY designated_on, party")
UNDATED = "MATCH (party)-[l:UK_LISTED_AS]->(d:UKDesignated) WHERE " + STRONG + " AND coalesce(d.designated_on, '') = '' RETURN count(DISTINCT party) AS n"
OTHER_LISTS = ("MATCH (c:Company) WHERE c.number IN $numbers "
               "OPTIONAL MATCH (c)-[o:LISTED_AS]->(:Sanctioned) WHERE coalesce(o.exact_id, false) "
               "OPTIONAL MATCH (c)-[e:EU_LISTED_AS]->(:EUDesignated) WHERE coalesce(e.exact_id, false) "
               "RETURN c.number AS number, count(o) > 0 AS ofac, count(e) > 0 AS eu")
OWN_DESIGNATION = ("MATCH (c:Company)-[l:UK_LISTED_AS]->(d:UKDesignated) WHERE c.number IN $numbers AND " + STRONG +
                   " AND coalesce(d.designated_on, '') <> '' RETURN c.number AS number, min(d.designated_on) AS designated_on")


def relate(statement, parameters=None):
    command = [RELATE, "--database", str(DATABASE), "--read-only", "--mode", "jsonl", "--timeout", "1800000"]
    for name, value in (parameters or {}).items():
        command += ["--param", f"{name}={json.dumps(value)}"]
    result = subprocess.run(command + [statement], check=True, capture_output=True, text=True)
    return [json.loads(line) for line in result.stdout.splitlines() if line.startswith("{")]


def owned_on(statement, day):
    rows = relate(statement, {"asof": day})
    return {row["number"]: row for row in rows if row["owned"] or row["controlled"]}


def day_before(day):
    return (datetime.date.fromisoformat(day) - datetime.timedelta(days=1)).isoformat()


def days_between(first, second):
    return (datetime.date.fromisoformat(second) - datetime.date.fromisoformat(first)).days


def blocker_names(row, parties):
    return sorted({blocker["name"] for blocker in row["blockers"] if blocker["name"] in parties and (blocker["lo_pct"] > 50 or blocker["controls"])})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--today", default=datetime.date.today().isoformat())
    parser.add_argument("--output", type=Path, default=OUTPUT)
    parser.add_argument("--tsv", type=Path, default=TSV)
    args = parser.parse_args()
    started = time.time()
    statement = (QUERIES / "uk_owned_or_controlled_all_as_of.cypher").read_text()
    current = (QUERIES / "uk_owned_or_controlled_all.cypher").read_text()
    designations = relate(DESIGNATED)
    undated = relate(UNDATED)[0]["n"]
    by_day = {}
    for row in designations:
        by_day.setdefault(row["designated_on"], []).append(row)
    today_as_of = owned_on(statement, args.today)
    today_current = {row["number"]: row for row in relate(current) if row["owned"] or row["controlled"]}
    replay = []
    for day, parties in sorted(by_day.items()):
        before = owned_on(statement, day_before(day))
        after = owned_on(statement, day)
        names = {party["party"] for party in parties}
        reached = {number: row for number, row in after.items() if number not in before}
        replay.append((day, parties, reached, names))
    numbers = sorted({number for _, _, reached, _ in replay for number in reached})
    own = {row["number"]: row["designated_on"] for row in relate(OWN_DESIGNATION, {"numbers": numbers})} if numbers else {}
    others = {row["number"]: row for row in relate(OTHER_LISTS, {"numbers": numbers})} if numbers else {}
    rows = []
    for day, parties, reached, names in replay:
        for number, row in sorted(reached.items()):
            named = own.get(number)
            if row["directly_designated"]:
                status = "already named by the UK list on the day"
            elif named and named > day:
                status = "named by the UK list later"
            else:
                status = "never named by the UK list"
            rows.append({"day": day, "number": number, "name": row["name"] or number, "via": "; ".join(blocker_names(row, names)) or "; ".join(sorted(names)),
                         "status": status, "named_on": named or "", "lag_days": days_between(day, named) if named and named > day else "",
                         "ofac_listed": others.get(number, {}).get("ofac", False), "eu_listed": others.get(number, {}).get("eu", False),
                         "today": "owned or controlled today" if number in today_as_of else "not owned or controlled today"})
    later = [row for row in rows if row["status"] == "named by the UK list later"]
    never = [row for row in rows if row["status"] == "never named by the UK list"]
    same = [row for row in rows if row["status"] == "already named by the UK list on the day"]
    ceased = [row for row in rows if row["today"] == "not owned or controlled today"]
    agree = set(today_as_of) == set(today_current)
    lines = [
        "past-date replay of the UK owned-or-controlled test (OFSI general guidance 4.1), statement queries/uk_owned_or_controlled_all_as_of.cypher with $asof",
        "as of a date: a stake counts if it was notified on or before the date and had not ceased by it (OWNS, and OWNED for stakes that have since ended); "
        "a party counts as designated if its UK Sanctions List entry has designated_on on or before the date",
        "replay: for every date on which the UK designated a party this store matches strongly (registration number, or a unique name match with "
        "birth month and year for a person), the statement runs as of the day before and as of that day; the companies owned or controlled on the day "
        "and not the day before are the ones that designation reached",
        f"scope: the Companies House PSC snapshot holds ended stakes only for companies tied to a listed party, and the register cannot show a stake "
        f"that was never filed; UK only, because the OFAC SDN list carries no designation dates; {undated} strongly matched UK-designated parties "
        f"have no designated_on and are left out",
        f"check: as of {args.today}, the as-of statement and queries/uk_owned_or_controlled_all.cypher agree on the owned-or-controlled set: "
        f"{'yes' if agree else 'NO'} ({len(today_as_of)} and {len(today_current)} companies)",
        f"designation dates replayed: {len(by_day)}, parties: {len(designations)}",
        f"companies owned or controlled from the day of a designation, not the day before: {len(rows)}",
        f"  already named by the UK list on the day: {len(same)}",
        f"  named by the UK list later: {len(later)}" + (f", median {statistics.median(row['lag_days'] for row in later):g} days later" if later else ""),
        f"  never named by the UK list: {len(never)}, of which on the OFAC or EU list by registration number: "
        f"{sum(row['ofac_listed'] or row['eu_listed'] for row in never)}",
        f"  owned or controlled on the day but not today (stake since ended or sold): {len(ceased)}",
        "",
        "per designation date: date | parties designated that day | companies reached | already named | named later | never named",
    ]
    for day, parties, reached, names in replay:
        here = [row for row in rows if row["day"] == day]
        lines.append(f"{day} | {', '.join(sorted(names))} | {len(here)} | {sum(r['status'] == 'already named by the UK list on the day' for r in here)} | "
                     f"{sum(r['status'] == 'named by the UK list later' for r in here)} | {sum(r['status'] == 'never named by the UK list' for r in here)}")
    lines += ["", "companies: date | number | name | through | status | own UK designation | days later | today"]
    for row in rows:
        lines.append(f"{row['day']} | {row['number']} | {row['name']} | {row['via']} | {row['status']} | {row['named_on'] or '-'} | "
                     f"{row['lag_days'] if row['lag_days'] != '' else '-'} | {row['today']}")
    lines.append(f"seconds: {time.time() - started:.0f}")
    args.output.write_text("\n".join(lines) + "\n")
    columns = ["day", "number", "name", "via", "status", "named_on", "lag_days", "ofac_listed", "eu_listed", "today"]
    args.tsv.write_text("\t".join(columns) + "\n" + "".join("\t".join(str(row[c]) for c in columns) + "\n" for row in rows))
    print("\n".join(lines[:12]))
    if not agree:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
