import argparse
import hashlib
import json
import random
import re
import subprocess
import sys
import time
from pathlib import Path
import os

os.environ.setdefault("RELATE_MAX_ROWS", "0")

ROOT = Path(__file__).resolve().parent.parent
RELATE = Path.home() / ".local" / "bin" / "relate"
DATABASE = ROOT / "linkmap.rl"
QUERY_DIR = ROOT / "queries"
RESULTS_TEXT = ROOT / "results" / "usefulness.txt"
RESULTS_JSON = ROOT / "results" / "usefulness.json"
SEED = 887
DEPTH = 4
BATCH = 2000
CHECK_SIZE = 300

POPULATION_QUERY = """MATCH (c:Company)
WHERE c.external = false
  AND EXISTS { (c)<-[:OWNS|CONTROLS]-(:Company) }
  AND NOT EXISTS { (c)<-[:OWNS|CONTROLS]-(:Person) }
RETURN c.number AS number
ORDER BY number"""

BATCH_QUERY = f"""UNWIND $numbers AS number
MATCH (t:Company {{number: number}})
OPTIONAL MATCH p = (t)<-[:OWNS*1..{DEPTH}]-(o)
WHERE NOT EXISTS {{ (o)<-[:OWNS]-() }}
  AND all(x IN nodes(p) WHERE single(y IN nodes(p) WHERE y = x))
WITH number, o,
     reduce(s = 1.0, x IN relationships(p) | s * x.shares_lo / 100.0) * 100 AS chain_lo,
     reduce(s = 1.0, x IN relationships(p) | s * x.shares_hi / 100.0) * 100 AS chain_hi
WITH number, o, count(*) AS chains, sum(chain_lo) AS raw_lo, sum(chain_hi) AS raw_hi
WITH number, o,
     CASE WHEN raw_lo > 100 THEN 100.0 ELSE raw_lo END AS eff_lo,
     CASE WHEN raw_hi > 100 THEN 100.0 ELSE raw_hi END AS eff_hi
RETURN number,
       count(o) AS owners,
       sum(CASE WHEN o:Person AND eff_lo >= 25 THEN 1 ELSE 0 END) AS persons_confirmed,
       sum(CASE WHEN o:Person AND eff_hi >= 25 THEN 1 ELSE 0 END) AS persons_possible,
       sum(CASE WHEN o:Company AND eff_lo >= 25 THEN 1 ELSE 0 END) AS companies_confirmed
ORDER BY number"""

HAS_CORPORATE_OWNS = """MATCH (c:Company)
WHERE c.external = false
  AND EXISTS { (c)<-[:OWNS|CONTROLS]-(:Company) }
  AND NOT EXISTS { (c)<-[:OWNS|CONTROLS]-(:Person) }
  AND EXISTS { (c)<-[:OWNS]-(:Company) }
RETURN c.number AS number
ORDER BY number"""


def run_many(statements, params=None):
    command = [str(RELATE), "--database", str(DATABASE), "--read-only", "--mode", "envelope", "--timings"]
    for name, value in (params or {}).items():
        command += ["--param", f"{name}={json.dumps(value)}"]
    command += ["-c", "; ".join(statements)]
    completed = subprocess.run(command, capture_output=True, text=True)
    if completed.returncode != 0:
        sys.exit(completed.stdout + completed.stderr)
    envelopes = [json.loads(line) for line in completed.stdout.splitlines() if line.strip()]
    if len(envelopes) != len(statements):
        sys.exit(f"expected {len(statements)} envelopes, got {len(envelopes)}")
    return envelopes


def run(statement, params=None):
    return run_many([statement], params)[0]


def with_depth(text):
    return re.sub(r"\*1\.\.\d+", f"*1..{DEPTH}", text)


def memo_owner_flags(numbers):
    text = with_depth((QUERY_DIR / "effective_ownership.cypher").read_text().strip())
    statements = [re.sub(r"\$number\b", f"$number_{index}", text) for index in range(len(numbers))]
    params = {f"number_{index}": number for index, number in enumerate(numbers)}
    flags = []
    for envelope in run_many(statements, params):
        persons = [r for r in envelope["rows"] if r["owner_type"] == "Person"]
        flags.append({
            "persons_confirmed": sum(1 for r in persons if r["eff_lo"] >= 25),
            "persons_possible": sum(1 for r in persons if r["eff_hi"] >= 25),
        })
    return flags


def classify(row):
    if row["persons_confirmed"] > 0:
        return "confirmed"
    if row["persons_possible"] > 0:
        return "possible_only"
    return "none"


def measure(numbers):
    rows = []
    for start in range(0, len(numbers), BATCH):
        chunk = numbers[start:start + BATCH]
        rows += run(BATCH_QUERY, {"numbers": chunk})["rows"]
        print(f"{len(rows)}/{len(numbers)}", flush=True)
    return rows


def share(count, total):
    return round(100.0 * count / total, 2) if total else 0.0


def summarise(rows):
    total = len(rows)
    tally = {"confirmed": 0, "possible_only": 0, "none": 0}
    company_only_end = 0
    for row in rows:
        kind = classify(row)
        tally[kind] += 1
        if kind == "none" and row["owners"] > 0:
            company_only_end += 1
    return {
        "n": total,
        "confirmed": tally["confirmed"],
        "confirmed_pct": share(tally["confirmed"], total),
        "possible_only": tally["possible_only"],
        "possible_only_pct": share(tally["possible_only"], total),
        "confirmed_or_possible": tally["confirmed"] + tally["possible_only"],
        "confirmed_or_possible_pct": share(tally["confirmed"] + tally["possible_only"], total),
        "no_person_found": tally["none"],
        "no_person_found_pct": share(tally["none"], total),
        "no_person_found_but_chain_ends_at_company": company_only_end,
        "no_person_found_no_chain": tally["none"] - company_only_end,
    }


def render(report):
    full = report["population"]
    main = report["measured"]
    lines = [
        "LinkMap usefulness: who a corporate-only register page leaves unnamed",
        "",
        "Method",
        "- Store: linkmap.rl, opened with --read-only. Nothing is written.",
        "- Population: Company nodes that are register filers (external = false) with at least one corporate PSC edge (OWNS or CONTROLS from a Company) and no person PSC edge (no OWNS or CONTROLS from a Person). This is a page that shows only corporate PSCs.",
        f"- Question per company: does the effective_ownership chain computation, with the same OWNS chains of 1 to {DEPTH} hops as results/eval_results.txt, return a natural person (a Person node) as an ultimate owner?",
        "- Confirmed: at least one Person with eff_lo >= 25. Possible only: no confirmed Person, at least one Person with eff_hi >= 25. Neither: no Person reaches 25 even at the upper bound, or the chain ends at a company.",
        "- eff_lo and eff_hi are chain products of the register's published bands, summed over chains per owner and capped at 100.",
        f"- Chain depth cap {DEPTH}. Chains cannot revisit a node.",
        "- The batched statement in scripts/usefulness.py is a copy of queries/effective_ownership.cypher run for many companies at once. The script checks it against the unmodified queries/effective_ownership.cypher on a seeded sample of %d companies; mismatches: %d." % (report["equivalence_check"]["checked"], report["equivalence_check"]["mismatches"]),
        "",
        "Population",
        f"- Companies with a corporate-only PSC page: {full['population_size']}",
        f"- Of these with at least one corporate OWNS edge (a stake band): {full['with_corporate_owns']}",
        f"- Measured: {report['sampling']['description']}",
    ]
    if report["sampling"]["sampled"]:
        lines += [
            f"- Sample seed {SEED}, size {main['n']}, drawn with random.Random({SEED}).sample over the population numbers sorted ascending.",
            f"- Sample sha256 (sorted company numbers, one per line): {report['sampling']['sample_sha256']}",
        ]
    lines += [
        f"- Population sha256 (same format): {report['sampling']['population_sha256']}",
        "",
        f"Results (N = {main['n']})",
        f"Named natural person, confirmed (eff_lo >= 25): {main['confirmed']} ({main['confirmed_pct']}%)",
        f"Possible only (eff_hi >= 25, no confirmed person): {main['possible_only']} ({main['possible_only_pct']}%)",
        f"Confirmed or possible: {main['confirmed_or_possible']} ({main['confirmed_or_possible_pct']}%)",
        f"No person found: {main['no_person_found']} ({main['no_person_found_pct']}%)",
        f"  of which at least one chain exists but no Person reaches 25 at the upper bound (the chain ends at a company, or the person stake is below 25): {main['no_person_found_but_chain_ends_at_company']}",
        f"  of which no complete OWNS chain within 4 hops (control-only corporate PSC, a cycle, or a chain longer than 4): {main['no_person_found_no_chain']}",
        "",
        "What Companies House shows on these pages: 0 natural persons by construction of the population.",
        "",
        "Limits",
        "- The store is a snapshot of the UK PSC register. A corporate PSC that is a foreign entity has no register entry above it, so the chain stops there.",
        "- Person identity is a normalised name plus birth year and month. Two people sharing both collapse into one node.",
        "- Bands, not exact stakes. Confirmed uses the lower bounds, so it is conservative.",
        "- This counts names LinkMap returns. It does not check them against an independent source; the live Companies House hand-check is a separate script.",
        "",
        f"Runtime: {report['runtime_seconds']} s total, {report['measure_seconds']} s for the measurement over {main['n']} companies.",
    ]
    return "\n".join(lines) + "\n"


def digest(numbers):
    return hashlib.sha256("\n".join(numbers).encode()).hexdigest()


def equivalence_check(numbers, rows_by_number):
    rng = random.Random(SEED)
    picks = rng.sample(numbers, min(CHECK_SIZE, len(numbers)))
    mismatches = 0
    for number, expected in zip(picks, memo_owner_flags(picks)):
        row = rows_by_number[number]
        if expected["persons_confirmed"] != row["persons_confirmed"] or expected["persons_possible"] != row["persons_possible"]:
            mismatches += 1
    return {"checked": len(picks), "mismatches": mismatches}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--sample", type=int, default=0)
    args = parser.parse_args()
    started = time.time()
    population = [r["number"] for r in run(POPULATION_QUERY)["rows"]]
    with_owns = len(run(HAS_CORPORATE_OWNS)["rows"])
    sampled = 0 < args.sample < len(population)
    numbers = random.Random(SEED).sample(population, args.sample) if sampled else population
    numbers = sorted(numbers)
    measure_started = time.time()
    rows = measure(numbers)
    measure_seconds = round(time.time() - measure_started, 1)
    rows_by_number = {row["number"]: row for row in rows}
    check = equivalence_check(numbers, rows_by_number)
    description = (
        f"seeded sample of {len(numbers)} of {len(population)}" if sampled else f"the full population, {len(population)} companies"
    )
    report = {
        "seed": SEED,
        "depth_cap": DEPTH,
        "population": {"population_size": len(population), "with_corporate_owns": with_owns},
        "sampling": {
            "sampled": sampled,
            "description": description,
            "population_sha256": digest(population),
            "sample_sha256": digest(numbers),
        },
        "equivalence_check": check,
        "measured": summarise(rows),
        "measure_seconds": measure_seconds,
        "runtime_seconds": round(time.time() - started, 1),
    }
    RESULTS_TEXT.write_text(render(report))
    RESULTS_JSON.write_text(json.dumps(report, indent=2) + "\n")
    print(RESULTS_TEXT.read_text())


if __name__ == "__main__":
    main()
