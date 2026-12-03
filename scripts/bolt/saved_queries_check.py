import csv
import json
import shutil
import subprocess
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RELATE = shutil.which("relate") or str(Path.home() / ".local" / "bin" / "relate")
CSV = ROOT / "scripts" / "bolt" / "linkmap_saved_queries.csv"
OUT = ROOT / "results" / "saved_queries_check.txt"
PARAMS = ["--param", 'number="02873779"', "--param", "window=365"]


def main():
    with CSV.open(newline="") as handle:
        rows = [row for row in csv.DictReader(handle) if row["isFolder"] == "false"]
    lines = [f"saved queries: {CSV.relative_to(ROOT)}, {len(rows)} entries, each run read-only on linkmap.rl with $number = 02873779 and $window = 365", ""]
    passed = 0
    for row in rows:
        query = row["query"]
        if query.startswith(":param"):
            lines.append(f"SKIP {row['name']}: Browser parameter command")
            continue
        started = time.time()
        completed = subprocess.run([RELATE, "query", "--database", str(ROOT / "linkmap.rl"), "--read-only", "--mode", "envelope", "--timeout", "600", *PARAMS],
                                   input=query, capture_output=True, text=True)
        seconds = time.time() - started
        if completed.returncode == 0:
            result = json.loads(completed.stdout.splitlines()[0])
            passed += 1
            lines.append(f"PASS {row['name']}: {len(result['rows'])} rows in {seconds:.1f} s")
        else:
            lines.append(f"FAIL {row['name']}: exit {completed.returncode}: {completed.stderr.strip()[:200]}")
    runnable = sum(1 for row in rows if not row["query"].startswith(":param"))
    lines += ["", f"passed: {passed} of {runnable} runnable queries"]
    OUT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
