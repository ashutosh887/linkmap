import argparse
import json
import random
import statistics
import subprocess
import sys
from pathlib import Path
import os

os.environ.setdefault("RELATE_MAX_ROWS", "0")

sys.path.insert(0, str(Path(__file__).resolve().parent))
from memo import QUERY_NAMES, RELATE, ROOT, SCREENING_QUERY_NAMES, build_memo


def owned_company_numbers(database):
    statement = "MATCH (c:Company)<-[:OWNS]-() RETURN DISTINCT c.number AS number ORDER BY number"
    command = [str(RELATE), "--database", str(database), "--read-only", "--mode", "envelope", "-c", statement]
    completed = subprocess.run(command, capture_output=True, text=True, check=True)
    return [row["number"] for row in json.loads(completed.stdout)["rows"]]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--database", default=str(ROOT / "linkmap.rl"))
    parser.add_argument("--count", type=int, default=50)
    parser.add_argument("--seed", type=int, default=887)
    parser.add_argument("--output", default=str(ROOT / "results" / "memo_timing.txt"))
    args = parser.parse_args()
    sample = random.Random(args.seed).sample(owned_company_numbers(args.database), args.count)
    totals = []
    without_witness = []
    witness_ms = []
    screening_ms = {name: [] for name in SCREENING_QUERY_NAMES}
    full_memo_ms = []
    for number in sample:
        memo = build_memo(args.database, number, 4)
        totals.append(memo["elapsed_ms_total"])
        without_witness.append(memo["elapsed_ms_without_witness"])
        witness_ms.append(memo["elapsed_ms_by_query"]["witness"])
        for name in SCREENING_QUERY_NAMES:
            screening_ms[name].append(memo["elapsed_ms_screening"][name])
        full_memo_ms.append(memo["elapsed_ms_total"] + sum(memo["elapsed_ms_screening"].values()))
    count_ms = memo["witness_total_edges_count_ms"]
    lines = [
        f"database: {Path(args.database).name}",
        f"companies: {len(totals)} random with at least one OWNS owner, seed {args.seed}",
        "elapsed_ms is the sum of query timings reported by relate (excludes process start)",
        f"ownership statements: {', '.join(QUERY_NAMES)} ({len(QUERY_NAMES)} statements)",
        f"without witness: the {len(QUERY_NAMES) - 1} ownership statements other than witness",
        "with witness: all ownership statements, witness k of N with N passed as a parameter",
        f"without_witness_min_ms: {min(without_witness):.1f}",
        f"without_witness_median_ms: {statistics.median(without_witness):.1f}",
        f"without_witness_max_ms: {max(without_witness):.1f}",
        f"with_witness_min_ms: {min(totals):.1f}",
        f"with_witness_median_ms: {statistics.median(totals):.1f}",
        f"with_witness_max_ms: {max(totals):.1f}",
        f"screening statements: {', '.join(SCREENING_QUERY_NAMES)} ({len(SCREENING_QUERY_NAMES)} statements)",
        *[f"{name}_median_ms: {statistics.median(screening_ms[name]):.1f} (max {max(screening_ms[name]):.1f})" for name in SCREENING_QUERY_NAMES],
        f"full_memo_min_ms: {min(full_memo_ms):.1f} ({len(QUERY_NAMES) + len(SCREENING_QUERY_NAMES)} statements: {len(QUERY_NAMES)} ownership, {len(SCREENING_QUERY_NAMES)} screening; the ownership loop statement is not timed here)",
        f"full_memo_median_ms: {statistics.median(full_memo_ms):.1f}",
        f"full_memo_max_ms: {max(full_memo_ms):.1f}",
        f"witness_query_median_ms: {statistics.median(witness_ms):.1f}",
        f"witness_n_edges: {memo['witness_total_edges']}",
        f"witness_n_count_ms: {count_ms:.1f} (computed once per store, excluded from every figure above)",
    ]
    Path(args.output).write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
