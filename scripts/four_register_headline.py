import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RESULTS = ROOT / "results"
REGISTERS = [
    ("UK", "four_regime_counts.txt", None),
    ("Latvia", "lv_four_regime_counts.txt", ("lv_counts.txt", "Latvian-registered companies")),
    ("Estonia", "ee_four_regime_counts.txt", ("ee_counts.txt", "Estonian-registered companies")),
    ("Slovakia", "sk_four_regime_counts.txt", ("sk_counts.txt", "Slovak-registered companies")),
]
STRICT = "company-and-dob-matched-person-blockers"
ALL = "all-blockers"


def blocked(text, rule):
    match = re.search(rf"\[{re.escape(rule)}\] OFAC blocked: (\d+); possible only: (\d+)", text)
    if not match:
        raise SystemExit(f"no OFAC line for {rule}")
    return int(match.group(1)), int(match.group(2))


def companies(register):
    if register is None:
        return json.loads((RESULTS / "schema_counts.json").read_text())["nodes"]["Company"], "schema_counts.json nodes.Company"
    name, label = register
    match = re.search(rf"{re.escape(label)}: (\d+)", (RESULTS / name).read_text())
    return int(match.group(1)), f"{name} {label}"


def main():
    lines = [
        "OFAC 50% rule, confirmed blocked (lower bound of the aggregate stake 50% or more), per register, read from each register's four-regime counts",
        f"strict rule: [{STRICT}]: blockers are listed companies and listed persons whose name and birth month and year match the register",
        f"name-only leads: [{ALL}] minus strict: blocked only if a person matched by name alone is the listed person; the Estonian and Slovak data give no birth date for a person, and Latvia's only for old-format personal codes",
        "",
    ]
    totals = {"companies": 0, "strict": 0, "possible": 0, "leads": 0}
    for name, counts_file, register in REGISTERS:
        text = (RESULTS / counts_file).read_text()
        strict, possible = blocked(text, STRICT)
        everything, _ = blocked(text, ALL)
        count, source = companies(register)
        leads = everything - strict
        totals["companies"] += count
        totals["strict"] += strict
        totals["possible"] += possible
        totals["leads"] += leads
        lines.append(f"{name}: {count:,} companies ({source}); confirmed blocked {strict}; possible only {possible}; name-only leads {leads} ({counts_file})")
    lines += [
        "",
        f"four registers: {totals['companies']:,} companies; confirmed blocked {totals['strict']}; possible only {totals['possible']}; name-only leads {totals['leads']}",
    ]
    (RESULTS / "four_register_headline.txt").write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
