import csv
import sys
from collections import defaultdict
from fractions import Fraction
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from memo import ROOT, build_memo

CSV_DIR = ROOT / "data" / "work" / "csv"
DEPTH = 4


def load_owners_by_target():
    owners = defaultdict(list)
    for name in ("owns_company.csv", "owns_person.csv"):
        with open(CSV_DIR / name, newline="") as handle:
            for row in csv.DictReader(handle):
                owners[row[":END_ID(Entity)"]].append(
                    (row[":START_ID(Entity)"], int(row["shares_lo:int"]), int(row["shares_hi:int"]))
                )
    return owners


def chains_from_raw(owners, target):
    found = []
    stack = [(target, [target], [])]
    while stack:
        node, visited, stakes = stack.pop()
        parents = owners.get(node, [])
        if stakes and not parents:
            found.append((visited, stakes))
            continue
        if len(stakes) == DEPTH:
            continue
        for parent, lo, hi in parents:
            if parent in visited:
                continue
            stack.append((parent, visited + [parent], stakes + [(lo, hi)]))
    return found


def main():
    number = sys.argv[1]
    database = sys.argv[2]
    owners = load_owners_by_target()
    raw_chains = chains_from_raw(owners, "C" + number)
    totals = defaultdict(lambda: [Fraction(0), Fraction(0)])
    lines = [f"Hand check for company {number}", "Raw rows read from data/work/csv/owns_company.csv and owns_person.csv", ""]
    for visited, stakes in raw_chains:
        lo = Fraction(1)
        hi = Fraction(1)
        for stake_lo, stake_hi in stakes:
            lo *= Fraction(stake_lo, 100)
            hi *= Fraction(stake_hi, 100)
        owner = visited[-1]
        totals[owner][0] += lo * 100
        totals[owner][1] += hi * 100
        factors_lo = " x ".join(f"{s[0]}/100" for s in reversed(stakes))
        factors_hi = " x ".join(f"{s[1]}/100" for s in reversed(stakes))
        lines.append(f"chain {' -> '.join(reversed(visited))}")
        lines.append(f"  lo = {factors_lo} = {float(lo * 100)}%")
        lines.append(f"  hi = {factors_hi} = {float(hi * 100)}%")
    lines.append("")
    memo = build_memo(database, number, DEPTH)
    relate_by_id = {owner["owner_id"]: owner for owner in memo["owners"]}
    lines.append("owner totals: by hand (sum across chains, cap at 100) vs Relate memo")
    matched = len(totals) == len(relate_by_id)
    for entity_id, (lo, hi) in totals.items():
        lo_capped = float(min(lo, Fraction(100)))
        hi_capped = float(min(hi, Fraction(100)))
        relate_owner = relate_by_id.get(entity_id[1:])
        lines.append(f"  {entity_id[1:]}: by hand lo={float(lo)} hi={float(hi)} capped {lo_capped}-{hi_capped}")
        if relate_owner is None:
            matched = False
            lines.append("    relate: missing")
            continue
        lines.append(f"    relate: lo={relate_owner['effective_lo_pct']} hi={relate_owner['effective_hi_pct']}")
        matched = matched and abs(relate_owner["effective_lo_pct"] - lo_capped) < 1e-9 and abs(relate_owner["effective_hi_pct"] - hi_capped) < 1e-9
    lines.append("")
    lines.append("MATCH" if matched else "MISMATCH")
    print("\n".join(lines))
    sys.exit(0 if matched else 1)


if __name__ == "__main__":
    main()
