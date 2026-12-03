import json
import subprocess
from pathlib import Path
import os

os.environ.setdefault("RELATE_MAX_ROWS", "0")

ROOT = Path(__file__).resolve().parent.parent
RELATE = str(Path.home() / ".local" / "bin" / "relate")
OUTPUT = ROOT / "results" / "ofac50_script_check.txt"


def rows(query_name):
    statement = (ROOT / "queries" / f"{query_name}.cypher").read_text()
    result = subprocess.run([RELATE, "--database", str(ROOT / "linkmap.rl"), "--read-only", "--mode", "jsonl",
                             "--timeout", "600000", statement], check=True, capture_output=True, text=True)
    parsed = [json.loads(line) for line in result.stdout.splitlines() if line.startswith("{")]
    return {row["number"]: (row["lo_pct"], row["hi_pct"], row["confirmed"], row["directly_listed"]) for row in parsed}


def main():
    used_by_script = rows("ofac_50_all")
    checked_by_fixture = rows("ofac_50_blockers_all")
    differing = sorted(number for number in used_by_script.keys() | checked_by_fixture.keys()
                       if used_by_script.get(number) != checked_by_fixture.get(number))
    lines = [
        "scripts/ofac50.py store-wide statement: queries/ofac_50_all.cypher",
        "statement checked against OFAC FAQ 401 by scripts/rule_fixture_check.py: queries/ofac_50_blockers_all.cypher (results/ofac_faq401_check.txt)",
        "the two statements share their ownership walk; blockers_all returns the blocker detail as well",
        f"rows from ofac_50_all: {len(used_by_script)}",
        f"rows from ofac_50_blockers_all: {len(checked_by_fixture)}",
        f"companies whose lo, hi, confirmed or directly_listed differ: {len(differing)}",
    ]
    OUTPUT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


main()
