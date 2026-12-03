import csv
import hashlib
import json
import re
import statistics
import subprocess
import sys
from pathlib import Path
import os

os.environ.setdefault("RELATE_MAX_ROWS", "0")

ROOT = Path(__file__).resolve().parent.parent
QUERY_DIR = ROOT / "queries"
RELATE = Path.home() / ".local" / "bin" / "relate"
SOURCE_DATABASE = ROOT / "linkmap.rl"
DATABASE = ROOT / "data" / "work" / "eval.rl"
FROZEN_SET = ROOT / "evals" / "frozen_set.csv"
FROZEN_HASH = ROOT / "evals" / "frozen_set.sha256"
RESULTS_TEXT = ROOT / "results" / "eval_results.txt"
RESULTS_JSON = ROOT / "results" / "eval_results.json"
BATCH_SIZE = 20
DEPTH = 4
MEMO_QUERIES = ["effective_ownership", "threshold_25", "ownership_chains", "control_paths"]
CHAIN_FILTER = "AND all(x IN nodes(p) WHERE single(y IN nodes(p) WHERE y = x))"
EXCLUSION = "\n  AND none(x IN relationships(p) WHERE elementId(x) = $excluded)"

HEADER = """LinkMap hold-out evaluation

Design
- Ground truth: a company A with a person P declared directly on the UK PSC register at shares_lo >= 25, where a chain of 2 to 4 OWNS hops from P to A through other companies also exists in the store. The pool and the frozen sample are in results/eval_pool.txt and evals/frozen_set.csv (sha256 in evals/frozen_set.sha256, checked before the run).
- Hold-out: the store is not modified. The id of the single direct A<-P OWNS edge is looked up and passed as a parameter. Every chain query (effective_ownership, threshold_25, ownership_chains) adds `none(x IN relationships(p) WHERE elementId(x) = $excluded)`. The baseline excludes the same id. Company-person pairs with more than one direct edge are not in the pool, so one id removes the whole declaration.
- LinkMap arm: the full memo queries from queries/ at depth cap 4. P counts as found when P is in the computed owner list with eff_lo >= 25 (confirmed) or eff_hi >= 25 (possible).
- Baseline arm: direct shareholders only (depth 1), same exclusion.

Limits
- The register publishes ownership bands (for example 25-50%), not exact stakes. Chain products of bands are intervals, so a person is "possible" when only the upper bound clears 25%.
- Person identity is a normalised name plus birth year and month. Two people sharing both collapse to one node, and one person with spelling variants splits into two.
- The held-out edge design tests whether the store's other edges recover a declaration. It is not a test against an independent external truth: the chain and the declaration come from the same register, so a company that also declares its parent chain is the favourable case.
- Baseline depth 1 with the declared edge removed cannot contain P by construction. The baseline row measures how much of the answer the direct edge alone carried, not a competing method's skill.
- "Undeclared extra owners" are ultimate owners computed at eff_lo >= 25 who are not among the register's direct declarations for that company. The register declares only direct controllers, so ultimate owners behind a corporate controller are expected to be absent from it. They are findings the register does not state, not errors, and this evaluation has no ground truth to call any of them right or wrong.
- Timing is the sum of the four memo statements (the witness statement is timed in results/memo_timing.txt) as reported by relate (elapsed_ms, excluding process start), several statements per process.
"""


def statement_text(name):
    return (QUERY_DIR / f"{name}.cypher").read_text().strip()


def with_depth(text):
    return re.sub(r"\*1\.\.\d+", f"*1..{DEPTH}", text)


def with_exclusion(text):
    if CHAIN_FILTER not in text:
        return text
    return text.replace(CHAIN_FILTER, CHAIN_FILTER + EXCLUSION)


def bind(text, index):
    text = re.sub(r"\$number\b", f"$number_{index}", text)
    return re.sub(r"\$excluded\b", f"$excluded_{index}", text)


BASELINE_QUERY = """MATCH (t:Company {number: $number})<-[r:OWNS]-(o)
WHERE elementId(r) <> $excluded
WITH o, sum(r.shares_lo) AS raw_lo, sum(r.shares_hi) AS raw_hi
RETURN coalesce(o.key, o.number) AS owner_id,
       CASE WHEN raw_lo > 100 THEN 100.0 ELSE raw_lo END AS eff_lo,
       CASE WHEN raw_hi > 100 THEN 100.0 ELSE raw_hi END AS eff_hi"""

DECLARED_QUERY = """MATCH (t:Company {number: $number})<-[:OWNS]-(o)
RETURN coalesce(o.key, o.number) AS owner_id"""

LOOKUP_QUERY = """MATCH (t:Company {number: $number})<-[d:OWNS]-(p:Person {key: $person})
RETURN elementId(d) AS rel_id"""


def run_batch(statements, params):
    command = [str(RELATE), "--database", str(DATABASE), "--read-only", "--mode", "envelope", "--timings"]
    for name, value in params.items():
        command += ["--param", f"{name}={json.dumps(value)}"]
    command += ["-c", "; ".join(statements)]
    completed = subprocess.run(command, capture_output=True, text=True)
    if completed.returncode != 0:
        sys.exit(completed.stdout + completed.stderr)
    envelopes = [json.loads(line) for line in completed.stdout.splitlines() if line.strip()]
    if len(envelopes) != len(statements):
        sys.exit(f"expected {len(statements)} envelopes, got {len(envelopes)}")
    return envelopes


def read_members():
    expected = FROZEN_HASH.read_text().split()[0]
    actual = hashlib.sha256(FROZEN_SET.read_bytes()).hexdigest()
    if expected != actual:
        sys.exit("frozen set does not match its sha256")
    with open(FROZEN_SET, newline="") as handle:
        return list(csv.DictReader(handle))


def lookup_edge_ids(members):
    for start in range(0, len(members), 100):
        batch = members[start:start + 100]
        statements, params = [], {}
        for index, member in enumerate(batch):
            statements.append(bind(LOOKUP_QUERY, index).replace("$person", f"$person_{index}"))
            params[f"number_{index}"] = member["company_number"]
            params[f"person_{index}"] = member["declared_person_key"]
        for member, envelope in zip(batch, run_batch(statements, params)):
            rows = envelope["rows"]
            if len(rows) != 1:
                sys.exit(f"{member['company_number']}: expected one direct edge, found {len(rows)}")
            member["excluded"] = rows[0]["rel_id"]


def evaluate_batch(batch):
    memo_statements = {name: with_exclusion(with_depth(statement_text(name))) for name in MEMO_QUERIES}
    statements, params = [], {}
    for index, member in enumerate(batch):
        for name in MEMO_QUERIES:
            statements.append(bind(memo_statements[name], index))
        statements.append(bind(BASELINE_QUERY, index))
        statements.append(bind(DECLARED_QUERY, index))
        params[f"number_{index}"] = member["company_number"]
        params[f"excluded_{index}"] = member["excluded"]
    envelopes = run_batch(statements, params)
    per_member = len(MEMO_QUERIES) + 2
    outcomes = []
    for index, member in enumerate(batch):
        chunk = envelopes[index * per_member:(index + 1) * per_member]
        memo = dict(zip(MEMO_QUERIES, chunk[:len(MEMO_QUERIES)]))
        outcomes.append(score(member, memo, chunk[-2], chunk[-1]))
    return outcomes


def parse_band(text):
    low, high = text.split("-")
    return int(low), int(high)


def score(member, memo, baseline, declared):
    person = member["declared_person_key"]
    owners = memo["effective_ownership"]["rows"]
    computed = {row["owner_id"]: row for row in owners}
    found = computed.get(person)
    base = {row["owner_id"]: row for row in baseline["rows"]}.get(person)
    declared_ids = {row["owner_id"] for row in declared["rows"]}
    declared_lo, declared_hi = parse_band(member["declared_band"])
    extras = [row for row in owners if row["eff_lo"] >= 25 and row["owner_id"] not in declared_ids]
    confirmed_owners = [row for row in owners if row["eff_lo"] >= 25]
    leaked = sum(member["excluded"] in chain["rel_ids"] for chain in memo["ownership_chains"]["rows"])
    return {
        "company_number": member["company_number"],
        "person_key": person,
        "declared_band": member["declared_band"],
        "excluded_rel_id": member["excluded"],
        "linkmap_confirmed": bool(found and found["eff_lo"] >= 25),
        "linkmap_possible": bool(found and found["eff_hi"] >= 25),
        "linkmap_band": [found["eff_lo"], found["eff_hi"]] if found else None,
        "band_overlaps_declared": bool(found and found["eff_lo"] <= declared_hi and found["eff_hi"] >= declared_lo),
        "baseline_confirmed": bool(base and base["eff_lo"] >= 25),
        "baseline_possible": bool(base and base["eff_hi"] >= 25),
        "baseline_present": base is not None,
        "confirmed_owner_count": len(confirmed_owners),
        "undeclared_extra_owners": len(extras),
        "excluded_edge_in_returned_chains": leaked,
        "memo_ms": sum(memo[name]["timings"]["elapsed_ms"] for name in MEMO_QUERIES),
        "effective_ownership_ms": memo["effective_ownership"]["timings"]["elapsed_ms"],
    }


def percentile(values, fraction):
    ordered = sorted(values)
    position = fraction * (len(ordered) - 1)
    low = int(position)
    high = min(low + 1, len(ordered) - 1)
    return ordered[low] + (ordered[high] - ordered[low]) * (position - low)


def rate(count, total):
    return round(100.0 * count / total, 2)


def summarise(results):
    total = len(results)
    count = lambda key: sum(1 for r in results if r[key])
    linkmap_any = sum(1 for r in results if r["linkmap_possible"])
    multihop_only = sum(1 for r in results if r["linkmap_possible"] and not r["baseline_possible"])
    multihop_only_confirmed = sum(1 for r in results if r["linkmap_confirmed"] and not r["baseline_confirmed"])
    memo_ms = [r["memo_ms"] for r in results]
    owner_ms = [r["effective_ownership_ms"] for r in results]
    extras = sum(r["undeclared_extra_owners"] for r in results)
    confirmed_owners = sum(r["confirmed_owner_count"] for r in results)
    return {
        "members": total,
        "linkmap_confirmed": count("linkmap_confirmed"),
        "linkmap_confirmed_pct": rate(count("linkmap_confirmed"), total),
        "linkmap_possible_only": linkmap_any - count("linkmap_confirmed"),
        "linkmap_possible_only_pct": rate(linkmap_any - count("linkmap_confirmed"), total),
        "linkmap_confirmed_or_possible": linkmap_any,
        "linkmap_confirmed_or_possible_pct": rate(linkmap_any, total),
        "linkmap_band_overlaps_declared": count("band_overlaps_declared"),
        "linkmap_band_overlaps_declared_pct": rate(count("band_overlaps_declared"), total),
        "linkmap_missed": total - linkmap_any,
        "baseline_found_confirmed": count("baseline_confirmed"),
        "baseline_found_possible": count("baseline_possible"),
        "baseline_found_pct": rate(count("baseline_possible"), total),
        "found_only_through_multihop": multihop_only,
        "found_only_through_multihop_pct": rate(multihop_only, total),
        "confirmed_only_through_multihop": multihop_only_confirmed,
        "confirmed_only_through_multihop_pct": rate(multihop_only_confirmed, total),
        "computed_confirmed_owners_total": confirmed_owners,
        "undeclared_extra_owners": extras,
        "undeclared_extra_owners_rate_of_confirmed_owners_pct": rate(extras, confirmed_owners),
        "memos_with_undeclared_extra_owner": sum(1 for r in results if r["undeclared_extra_owners"]),
        "memos_with_undeclared_extra_owner_pct": rate(sum(1 for r in results if r["undeclared_extra_owners"]), total),
        "excluded_edge_in_returned_chains": sum(r["excluded_edge_in_returned_chains"] for r in results),
        "memo_ms_median": round(statistics.median(memo_ms), 1),
        "memo_ms_p95": round(percentile(memo_ms, 0.95), 1),
        "effective_ownership_ms_median": round(statistics.median(owner_ms), 1),
        "effective_ownership_ms_p95": round(percentile(owner_ms, 0.95), 1),
        "rl_bytes": SOURCE_DATABASE.stat().st_size,
        "rl_mb": round(SOURCE_DATABASE.stat().st_size / 1e6, 1),
    }


def render(summary, pool_report):
    s = summary
    lines = [HEADER, "Pool", pool_report.strip(), "", "Results (n = %d)" % s["members"]]
    lines += [
        f"LinkMap confirmed (eff_lo >= 25): {s['linkmap_confirmed']} ({s['linkmap_confirmed_pct']}%)",
        f"LinkMap possible only (eff_hi >= 25, eff_lo < 25): {s['linkmap_possible_only']} ({s['linkmap_possible_only_pct']}%)",
        f"LinkMap confirmed or possible: {s['linkmap_confirmed_or_possible']} ({s['linkmap_confirmed_or_possible_pct']}%)",
        f"LinkMap computed band overlaps declared band: {s['linkmap_band_overlaps_declared']} ({s['linkmap_band_overlaps_declared_pct']}%)",
        f"LinkMap missed: {s['linkmap_missed']}",
        f"Baseline (direct only) found, confirmed: {s['baseline_found_confirmed']}, confirmed or possible: {s['baseline_found_possible']} ({s['baseline_found_pct']}%)",
        f"Found only through 2+ hops (LinkMap found, baseline did not): {s['found_only_through_multihop']} ({s['found_only_through_multihop_pct']}%)",
        f"Confirmed only through 2+ hops: {s['confirmed_only_through_multihop']} ({s['confirmed_only_through_multihop_pct']}%)",
        f"Computed owners at eff_lo >= 25 across all memos: {s['computed_confirmed_owners_total']}",
        f"Undeclared extra owners: {s['undeclared_extra_owners']} ({s['undeclared_extra_owners_rate_of_confirmed_owners_pct']}% of computed confirmed owners; {s['memos_with_undeclared_extra_owner']} memos, {s['memos_with_undeclared_extra_owner_pct']}%)",
        f"Held-out edge present in any returned chain (must be 0): {s['excluded_edge_in_returned_chains']}",
        f"Time per memo, four statements (ms): median {s['memo_ms_median']}, p95 {s['memo_ms_p95']}",
        f"Time of effective_ownership alone (ms): median {s['effective_ownership_ms_median']}, p95 {s['effective_ownership_ms_p95']}",
        f".rl size: {s['rl_bytes']} bytes ({s['rl_mb']} MB)",
    ]
    return "\n".join(lines) + "\n"


def main():
    if not DATABASE.exists() or DATABASE.stat().st_size != SOURCE_DATABASE.stat().st_size:
        sys.exit("copy linkmap.rl to data/work/eval.rl first")
    members = read_members()
    lookup_edge_ids(members)
    results = []
    for start in range(0, len(members), BATCH_SIZE):
        results += evaluate_batch(members[start:start + BATCH_SIZE])
        print(f"{len(results)}/{len(members)}", flush=True)
    summary = summarise(results)
    pool_report = (ROOT / "results" / "eval_pool.txt").read_text()
    RESULTS_TEXT.write_text(render(summary, pool_report))
    RESULTS_JSON.write_text(json.dumps({"summary": summary, "members": results}, indent=2) + "\n")
    print(RESULTS_TEXT.read_text())


if __name__ == "__main__":
    main()
