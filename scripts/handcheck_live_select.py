import csv
import hashlib
import json
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from sanctions_verdicts import DATABASE, ROOT, load_statement, ofac_view, run

SEED = 887
SAMPLE_SIZE = 20
OUTPUT = ROOT / "evals" / "handcheck_live_set.csv"
OUTPUT_HASH = ROOT / "evals" / "handcheck_live_set.sha256"
FIELDS = ["company_number", "company_name", "selection", "ofac_lo_pct", "ofac_hi_pct", "chains"]

PATH_MARKER = "collect([n IN nodes(path) | coalesce(n.name, n.number)]) AS paths"
PATH_WITH_BANDS = ("collect({ids: [n IN nodes(path) | coalesce(n.number, n.key)], "
                   "names: [n IN nodes(path) | coalesce(n.name, n.number)], "
                   "bands: [r IN relationships(path) | [r.shares_lo, r.shares_hi, r.notified_on]]}) AS paths")


def blocked_rows(database):
    statement = load_statement("ofac_50").replace("(target:Company {number: $number})", "(target:Company)")
    if PATH_MARKER not in statement:
        sys.exit("ofac_50.cypher no longer contains the path collection this script rewrites")
    return {row["number"]: row for row in run(database, statement.replace(PATH_MARKER, PATH_WITH_BANDS))}


def describe_chain(path):
    hops = []
    for index, band in enumerate(path["bands"]):
        hops.append(f"{path['ids'][index]} ({path['names'][index]}) -[{band[0]}-{band[1]}%, notified {band[2]}]->")
    hops.append(f"{path['ids'][-1]} ({path['names'][-1]})")
    return " ".join(hops)


def entry(view, selection):
    chains = [describe_chain(path) for blocker in view["blockers"] for path in blocker["paths"]]
    return {"company_number": view["number"], "company_name": view["name"], "selection": selection,
            "ofac_lo_pct": view["lo_pct"], "ofac_hi_pct": view["hi_pct"], "chains": " || ".join(sorted(chains))}


def main():
    rows = blocked_rows(DATABASE)
    company_blocked, others = [], []
    for number in sorted(rows):
        scoped = ofac_view(rows[number], "company-blockers-only")
        everything = ofac_view(rows[number], "all-blockers")
        if scoped and scoped["verdict"] == "blocked" and not scoped["directly_listed"]:
            company_blocked.append(entry(scoped, "company-blocker, not listed"))
        elif everything and everything["verdict"] == "blocked" and not everything["directly_listed"]:
            others.append(entry(everything, "other blocked, not listed"))
    generator = random.Random(SEED)
    chosen = company_blocked if len(company_blocked) <= SAMPLE_SIZE else generator.sample(company_blocked, SAMPLE_SIZE)
    shortfall = SAMPLE_SIZE - len(chosen)
    if shortfall > 0:
        chosen += generator.sample(others, min(shortfall, len(others)))
    chosen.sort(key=lambda item: item["company_number"])
    OUTPUT.parent.mkdir(exist_ok=True)
    with open(OUTPUT, "w", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=FIELDS, lineterminator="\n")
        writer.writeheader()
        writer.writerows(chosen)
    digest = hashlib.sha256(OUTPUT.read_bytes()).hexdigest()
    OUTPUT_HASH.write_text(f"{digest}  evals/handcheck_live_set.csv\n")
    print(json.dumps({"seed": SEED, "company_blocked_unlisted_pool": len(company_blocked),
                      "other_blocked_unlisted_pool": len(others), "selected": len(chosen),
                      "filled_from_other": max(0, len(chosen) - len(company_blocked)) if shortfall > 0 else 0,
                      "sha256": digest}))


if __name__ == "__main__":
    main()
