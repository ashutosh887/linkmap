import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")

ROOT = Path(__file__).resolve().parent.parent
DATABASE = ROOT / "linkmap.rl"
DATABASE_IN_USE = DATABASE
QUERIES = ROOT / "queries"
COUNTS_FILE = ROOT / "results" / "ofac50_counts.txt"
WEAK_FILE = ROOT / "results" / "sanctions_weak_matches.txt"
RELATE = os.environ.get("RELATE", str(Path.home() / ".local" / "bin" / "relate"))
RULE_URL = "https://ofac.treasury.gov/faqs/topic/1521"
RULE_TEXT = ("OFAC 50 Percent Rule: entities owned 50 percent or more, in the aggregate, directly or "
             "indirectly, by one or more blocked persons are themselves blocked.")
ENTITY_BLOCKERS_ONLY = ("MATCH (blocker)-[l:LISTED_AS]->(:Sanctioned)", "MATCH (blocker:Company)-[l:LISTED_AS]->(:Sanctioned)")
DOB_MATCHED_PERSONS = ("MATCH (blocker)-[l:LISTED_AS]->(:Sanctioned)\nWHERE (",
                       "MATCH (blocker)-[l:LISTED_AS]->(:Sanctioned)\nWHERE (blocker:Company OR l.match_strength = 'dob_match') AND (")
WEAK_RULE = ("strong listing = exact registration-number match, or exact normalised-name match with exactly 1 SDN candidate, "
             "not via alias only unless the birth month and year also match, and a normalised name of 2 or more tokens; weak listings are not used as blockers or chain stops")
STRONG = "(coalesce(l.exact_id, false) OR (NOT coalesce(l.country_conflict, false) AND l.candidates = 1 AND (NOT l.alias_only OR l.match_strength = 'dob_match') AND NOT coalesce(l.name_lead, false) AND size(split(l.normalised_name, ' ')) >= 2))"


def run(statement, parameters=None):
    command = [RELATE, "--database", str(DATABASE_IN_USE), "--read-only", "--mode", "jsonl", "--timeout", "600000"]
    for name, value in (parameters or {}).items():
        command += ["--param", f"{name}={json.dumps(value)}"]
    result = subprocess.run(command + [statement], check=True, capture_output=True, text=True)
    return [json.loads(line) for line in result.stdout.splitlines() if line.startswith("{")]


def memo(number):
    rows = run((QUERIES / "ofac_50.cypher").read_text(), {"number": number})
    print(f"rule: {RULE_TEXT}\nsource: {RULE_URL}\nweak-match rule: {WEAK_RULE}")
    if not rows:
        print(f"{number}: no stake held by a listed party through OWNS chains of up to 6 hops")
        return
    row = rows[0]
    verdict = "blocked (confirmed)" if row["confirmed"] else "possibly blocked" if row["possible"] else "not blocked"
    print(f"{row['number']} {row['name']}: aggregate {row['lo_pct']:.2f}% to {row['hi_pct']:.2f}% -> {verdict}; "
          f"directly listed: {row['directly_listed']}")
    for blocker in row["blockers"]:
        print(f"  {blocker['name']}: {blocker['lo_pct']:.2f}% to {blocker['hi_pct']:.2f}% over {blocker['chains']} chain(s)")


def summarise(label, rows, off_register=frozenset()):
    confirmed = [row for row in rows if row["confirmed"]]
    possible_only = [row for row in rows if not row["confirmed"]]
    live = [row for row in confirmed if row["number"] not in off_register]
    return [
        f"{label} companies with aggregate hi>=50 (confirmed or possible): {len(rows)}",
        f"{label} confirmed (lo>=50): {len(confirmed)}",
        f"{label} possible only (lo<50, hi>=50): {len(possible_only)}",
        f"{label} confirmed and directly listed: {sum(row['directly_listed'] for row in confirmed)}",
        f"{label} confirmed, blocked but on no list: {sum(not row['directly_listed'] for row in confirmed)}",
        f"{label} confirmed and still on the register (not dissolved): {len(live)}",
        f"{label} confirmed, on the register and directly listed: {sum(row['directly_listed'] for row in live)}",
        f"{label} confirmed, on the register, blocked but on no list: {sum(not row['directly_listed'] for row in live)}",
        f"{label} confirmed but dissolved (on_register = false): {len(confirmed) - len(live)}",
        f"{label} possible only, on no list: {sum(not row['directly_listed'] for row in possible_only)}",
        f"{label} blocked-or-possible but on no list: {sum(not row['directly_listed'] for row in rows)}",
        f"{label} aggregate lo at the 100 cap: {sum(row['lo_pct'] >= 100 for row in rows)}",
        f"{label} aggregate hi at the 100 cap: {sum(row['hi_pct'] >= 100 for row in rows)}",
    ]


def store_wide():
    statement = (QUERIES / "ofac_50_all.cypher").read_text()
    lines = [f"rule: {RULE_TEXT}", f"source: {RULE_URL}",
             "convention (OFAC FAQ 401): a company owned 50% or more in aggregate by blocked parties is itself blocked, and its own stakes then count in full; "
             "aggregate = sum of the stakes held directly by blocked parties, lo from the share-band lower bounds over companies blocked at the lower bounds, "
             "hi from the upper bounds; up to 6 OWNS hops; aggregate lo and hi each capped at 100; tests/ofac_faq401_fixture checks FAQ 398, 399 and 401",
             f"weak-match rule: {WEAK_RULE}"]
    listed = run("MATCH (n)-[l:LISTED_AS]->(:Sanctioned) RETURN labels(n)[0] AS label, count(DISTINCT n) AS n ORDER BY label")
    lines += [f"listed nodes {row['label']}: {row['n']}" for row in listed]
    strong = run(f"MATCH (n)-[l:LISTED_AS]->(:Sanctioned) WHERE {STRONG} RETURN labels(n)[0] AS label, count(DISTINCT n) AS n ORDER BY label")
    lines += [f"strongly listed nodes {row['label']}: {row['n']}" for row in strong]
    exact = run("MATCH (n)-[l:LISTED_AS]->(:Sanctioned) WHERE coalesce(l.exact_id, false) RETURN labels(n)[0] AS label, count(DISTINCT n) AS n ORDER BY label")
    lines += [f"of which listed by exact registration number {row['label']}: {row['n']}" for row in exact]
    weak = run(f"MATCH (n)-[l:LISTED_AS]->(:Sanctioned) WHERE NOT ({STRONG}) RETURN labels(n)[0] AS label, count(DISTINCT n) AS n ORDER BY label")
    lines += [f"weakly listed nodes (excluded) {row['label']}: {row['n']}" for row in weak]
    off_register = {row["number"] for row in run("MATCH (c:Company) WHERE c.on_register = false RETURN c.number AS number")}
    lines.append(f"dissolved companies with a verdict (on_register = false, scripts/register_status.py): {len(off_register)}")
    lines += summarise("all-blockers", run(statement), off_register)
    lines += summarise("company-blockers-only", run(statement.replace(*ENTITY_BLOCKERS_ONLY)), off_register)
    assert DOB_MATCHED_PERSONS[0] in statement
    lines += summarise("company-and-dob-matched-person-blockers", run(statement.replace(*DOB_MATCHED_PERSONS)), off_register)
    for row in run("MATCH (n:Person)-[l:LISTED_AS]->(:Sanctioned) RETURN coalesce(l.match_strength, 'unlabelled') AS s, "
                   "count(DISTINCT n) AS n ORDER BY s"):
        lines.append(f"listed Person nodes by match_strength {row['s']}: {row['n']}")
    reasons = run("MATCH (n)-[l:LISTED_AS]->(:Sanctioned) WHERE NOT coalesce(l.exact_id, false) "
                  "RETURN labels(n)[0] AS label, l.candidates > 1 AS ambiguous, "
                  "l.alias_only AS alias_only, size(split(l.normalised_name, ' ')) < 2 AS single_token, count(*) AS edges "
                  "ORDER BY label, ambiguous, alias_only, single_token")
    weak_lines = [f"weak-match rule: {WEAK_RULE}"]
    weak_lines += [f"{row['label']} edges ambiguous={row['ambiguous']} alias_only={row['alias_only']} "
                   f"single_token={row['single_token']}: {row['edges']}" for row in reasons]
    WEAK_FILE.write_text("\n".join(weak_lines) + "\n")
    COUNTS_FILE.parent.mkdir(exist_ok=True)
    COUNTS_FILE.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("number", nargs="?")
    parser.add_argument("--all", action="store_true")
    parser.add_argument("--database", type=Path, default=DATABASE)
    parser.add_argument("--counts-file", type=Path, default=ROOT / "results" / "ofac50_counts.txt")
    parser.add_argument("--weak-file", type=Path, default=ROOT / "results" / "sanctions_weak_matches.txt")
    args = parser.parse_args()
    global DATABASE_IN_USE, COUNTS_FILE, WEAK_FILE
    DATABASE_IN_USE, COUNTS_FILE, WEAK_FILE = args.database, args.counts_file, args.weak_file
    if args.all:
        store_wide()
    elif args.number:
        memo(args.number.zfill(8) if args.number.isdigit() else args.number.upper())
    else:
        sys.exit("give a company number or --all")


if __name__ == "__main__":
    main()
