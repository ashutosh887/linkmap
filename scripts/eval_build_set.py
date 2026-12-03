import csv
import hashlib
import json
import random
import subprocess
import sys
from pathlib import Path
import os

os.environ.setdefault("RELATE_MAX_ROWS", "0")

ROOT = Path(__file__).resolve().parent.parent
RELATE = Path.home() / ".local" / "bin" / "relate"
DATABASE = ROOT / "data" / "work" / "eval.rl"
FROZEN_SET = ROOT / "evals" / "frozen_set.csv"
FROZEN_HASH = ROOT / "evals" / "frozen_set.sha256"
POOL_REPORT = ROOT / "results" / "eval_pool.txt"
SEED = 887
SAMPLE_SIZE = 500
MAX_DEPTH = 4

POOL_QUERY = f"""
MATCH (a:Company)<-[d:OWNS]-(p:Person)
WHERE d.shares_lo >= 25
WITH a, p, count(*) AS direct_edges, collect(d) AS direct
WHERE direct_edges = 1
WITH a, p, direct[0] AS d
WHERE EXISTS {{
  MATCH q = (a)<-[:OWNS*2..{MAX_DEPTH}]-(p)
  WHERE all(x IN nodes(q) WHERE single(y IN nodes(q) WHERE y = x))
}}
RETURN a.number AS company_number, p.key AS person_key,
       d.shares_lo AS shares_lo, d.shares_hi AS shares_hi
ORDER BY company_number, person_key
"""

COUNT_QUERIES = {
    "direct_declarations_person_lo_ge_25": "MATCH (:Company)<-[d:OWNS]-(:Person) WHERE d.shares_lo >= 25 RETURN count(d) AS n",
    "declarations_with_single_direct_edge": (
        "MATCH (a:Company)<-[d:OWNS]-(p:Person) WHERE d.shares_lo >= 25 "
        "WITH a, p, count(*) AS c WHERE c = 1 RETURN count(*) AS n"
    ),
}


def run(statement):
    command = [str(RELATE), "--database", str(DATABASE), "--read-only", "--mode", "envelope", statement]
    completed = subprocess.run(command, capture_output=True, text=True)
    if completed.returncode != 0:
        sys.exit(completed.stdout + completed.stderr)
    return json.loads(completed.stdout.splitlines()[0])["rows"]


def band(row):
    return f"{row['shares_lo']}-{row['shares_hi']}"


def main():
    if not DATABASE.exists():
        sys.exit("copy linkmap.rl to data/work/eval.rl first")
    counts = {name: run(query)[0]["n"] for name, query in COUNT_QUERIES.items()}
    pool = run(POOL_QUERY)
    chosen = pool if len(pool) <= SAMPLE_SIZE else random.Random(SEED).sample(pool, SAMPLE_SIZE)
    chosen = sorted(chosen, key=lambda row: (row["company_number"], row["person_key"]))
    FROZEN_SET.parent.mkdir(exist_ok=True)
    with open(FROZEN_SET, "w", newline="") as handle:
        writer = csv.writer(handle, lineterminator="\n")
        writer.writerow(["company_number", "declared_person_key", "declared_band"])
        for row in chosen:
            writer.writerow([row["company_number"], row["person_key"], band(row)])
    digest = hashlib.sha256(FROZEN_SET.read_bytes()).hexdigest()
    FROZEN_HASH.write_text(f"{digest}  evals/frozen_set.csv\n")
    distinct_companies = len({row["company_number"] for row in pool})
    lines = [
        f"database: {DATABASE.name} (copy of linkmap.rl)",
        f"seed: {SEED}",
        f"max chain depth: {MAX_DEPTH}",
        f"direct person declarations with shares_lo >= 25: {counts['direct_declarations_person_lo_ge_25']}",
        f"of those, company-person pairs with exactly one direct edge: {counts['declarations_with_single_direct_edge']}",
        f"candidate pool (single direct edge and a 2+ hop chain also present): {len(pool)}",
        f"distinct companies in pool: {distinct_companies}",
        f"requested sample size: {SAMPLE_SIZE}",
        f"frozen set size: {len(chosen)}" + (" (pool smaller than requested, all used)" if len(pool) <= SAMPLE_SIZE else ""),
        f"sha256: {digest}",
    ]
    POOL_REPORT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
