import argparse
import statistics
import subprocess
import sys
import time
from pathlib import Path
import os

os.environ.setdefault("RELATE_MAX_ROWS", "0")

sys.path.insert(0, str(Path(__file__).resolve().parent))
from search import RELATE, ROOT, hybrid_search, search

TERMS = ["kentstone properties", "selvic shipping", "Müller cafe", "kala limited", "zzqxv unmatched"]
TYPO_TERMS = ["shipping selvic", "kentston properties", "selvic shiping"]
RUNS = 3


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--database", default=str(ROOT / "linkmap.rl"))
    parser.add_argument("--output", default=str(ROOT / "results" / "search_timing.txt"))
    args = parser.parse_args()
    version = subprocess.run([str(RELATE), "--version"], capture_output=True, text=True).stdout.splitlines()[0]
    lines = [
        f"binary: {RELATE}, {version}",
        f"database: {Path(args.database).name}, read-only, index company_name FULLTEXT on Company.name (standard-folding)",
        f"search: scripts/search.py logic, queries/search_company.cypher, AND query then OR fallback, {RUNS} process runs per term",
        "search_ms is the sum of relate execute timings for the statements run; wall_ms includes process start and store open",
    ]
    for term in TERMS:
        search_ms = []
        wall_ms = []
        for _ in range(RUNS):
            started = time.perf_counter()
            rows, elapsed, query = search(args.database, term)
            wall_ms.append((time.perf_counter() - started) * 1000)
            search_ms.append(elapsed)
        lines.append(
            f"{term!r}: rows {len(rows)}, matched query {query!r}, search_ms median {statistics.median(search_ms):.0f} "
            f"(min {min(search_ms):.0f}, max {max(search_ms):.0f}), wall_ms median {statistics.median(wall_ms):.0f}"
        )
    lines.append("hybrid: queries/search_company_hybrid.cypher, exact AND, prefix wildcard AND and fuzzy ~1 AND lists in one statement, fused by reciprocal rank (k 60) in scripts/search.py")
    for term in TERMS + TYPO_TERMS:
        search_ms = []
        wall_ms = []
        for _ in range(RUNS):
            started = time.perf_counter()
            rows, elapsed, query = hybrid_search(args.database, term)
            wall_ms.append((time.perf_counter() - started) * 1000)
            search_ms.append(elapsed)
        top = f"{rows[0]['number']} {rows[0]['name']}" if rows else "no rows"
        lines.append(
            f"hybrid {term!r}: rows {len(rows)}, top {top}, search_ms median {statistics.median(search_ms):.0f} "
            f"(min {min(search_ms):.0f}, max {max(search_ms):.0f}), wall_ms median {statistics.median(wall_ms):.0f}"
        )
    started = time.perf_counter()
    completed = subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "search.py"), "selvic shipping", "--database", args.database, "--pick", "1"],
        capture_output=True, text=True)
    lines.append(f"end to end, search.py 'selvic shipping' --pick 1 (search plus memo.py): exit {completed.returncode}, "
                 f"{(time.perf_counter() - started) * 1000:.0f} ms wall")
    lines.append("search.py first output line: " + completed.stdout.splitlines()[0])
    Path(args.output).write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
