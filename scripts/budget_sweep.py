import argparse
import csv
import hashlib
import json
import multiprocessing
import re
import sys
import time
from collections import Counter, defaultdict, deque
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
QUERIES = ROOT / "queries"
WEB_QUERIES = ROOT / "web" / "queries"
DEPTH = 4
DEPTH_PATTERN = re.compile(r"\*1\.\.\d+")
WITNESS_COUNT_BLOCK = re.compile(r"CALL \{.*?\}\s*(?=MATCH p)", re.DOTALL)
DEPTH_STATEMENTS = {"effective_ownership", "threshold_25", "ownership_chains", "witness", "graph_edges"}
CLI_STATEMENTS = ["effective_ownership", "threshold_25", "ownership_chains", "control_paths", "witness", "incomplete_branches",
                  "psc_flags", "ofac_50", "uk_owned_or_controlled", "owners_on_designation_date", "one_designation_away",
                  "eu_owned_or_controlled", "un_owned_or_controlled", "declared_parents", "regimes_loaded", "ownership_loops"]
BROWSER_ONLY = ["graph_edges", "listed_party", "uk_listed_party", "company_record"]
WEB_FILES = {"ownership_loops", "graph_edges", "listed_party", "uk_listed_party"}
COMPANY_RECORD = "MATCH (c:Company {number: $number}) RETURN c.number AS number, c.name AS name, c.status AS status, c.external AS external"
EDGE_COUNT = "MATCH ()-[r:OWNS|CONTROLS]->() RETURN count(r) AS n"
KEEP_ROWS = {"one_designation_away"}
SLOW_MS = 5000
EDGE_PAGE = 50000

_connection = None
_statements = None
_total = None


def statement_texts(overrides):
    texts = {}
    for name in CLI_STATEMENTS + BROWSER_ONLY:
        if name == "company_record":
            texts[name] = COMPANY_RECORD
            continue
        path = overrides.get(name) or (WEB_QUERIES if name in WEB_FILES else QUERIES) / f"{name}.cypher"
        text = Path(path).read_text().strip()
        if name in DEPTH_STATEMENTS:
            text = DEPTH_PATTERN.sub(f"*1..{DEPTH}", text, count=1)
        if name == "witness":
            text = WITNESS_COUNT_BLOCK.sub("WITH $total AS n\n", text)
        texts[name] = text
    return texts


def params_for(text, number, total):
    params = {}
    if "$number" in text:
        params["number"] = number
    if "$total" in text:
        params["total"] = total
    if "$owner_id" in text:
        params["owner_id"] = number
    return params


def connect(database, timeout):
    import relate
    connection = relate.connect(str(database), read_only=True)
    connection.statement_timeout = timeout
    return connection


def init_worker(database, timeout, statements, total):
    global _connection, _statements, _total
    _connection = connect(database, timeout)
    _statements = statements
    _total = total


def classify(error):
    text = str(error)
    if "NestedEvaluationBudget" in text or "nested evaluation exceeds" in text:
        return "budget"
    if "timeout" in text.lower() or "timed out" in text.lower() or "cancel" in text.lower():
        return "timeout"
    return "error"


def sweep_one(number):
    results = {}
    for name, text in _statements.items():
        started = time.monotonic()
        try:
            rows = [row.data() for row in _connection.execute(text, params_for(text, number, _total))]
            encoded = json.dumps(rows, ensure_ascii=False, sort_keys=True, default=str)
            entry = {"s": "ok", "ms": round((time.monotonic() - started) * 1000, 1), "n": len(rows),
                     "h": hashlib.sha1(encoded.encode()).hexdigest()[:16]}
            if name in KEEP_ROWS:
                entry["rows"] = json.loads(encoded)
        except Exception as error:
            entry = {"s": classify(error), "ms": round((time.monotonic() - started) * 1000, 1), "err": f"{type(error).__name__}: {str(error)[:300]}"}
        results[name] = entry
    return {"number": number, "results": results}


def all_company_numbers(database):
    connection = connect(database, None)
    numbers = sorted({row["n"] for row in connection.execute("MATCH (c:Company) RETURN c.number AS n") if row["n"] is not None})
    connection.close()
    return numbers


def edge_total(database):
    connection = connect(database, None)
    total = list(connection.execute(EDGE_COUNT))[0]["n"]
    connection.close()
    return total


def walk_counts(parents, nodes, steps):
    current = {node: 1 for node in nodes}
    totals = defaultdict(int)
    deepest = defaultdict(int)
    for step in range(1, steps + 1):
        following = defaultdict(int)
        for child, owners in parents.items():
            count = 0
            for owner in owners:
                count += current.get(owner, 0)
            if count:
                following[child] = count
                totals[child] += count
                deepest[child] = step
        current = following
    return totals, deepest


def upward(parents, start, hops, companies=None):
    seen = {start}
    frontier = deque([(start, 0)])
    while frontier:
        node, depth = frontier.popleft()
        if depth == hops:
            continue
        for owner in parents.get(node, ()):
            if owner not in seen:
                seen.add(owner)
                frontier.append((owner, depth + 1))
    seen.discard(start)
    return len(seen) if companies is None else sum(1 for node in seen if node in companies)


def select(args):
    connection = connect(args.database, None)
    number_of = {row["i"]: row["n"] for row in connection.execute("MATCH (c:Company) RETURN id(c) AS i, c.number AS n")}
    owns = defaultdict(list)
    walks = defaultdict(list)
    highest = max(number_of)
    for low in range(0, highest + 1, EDGE_PAGE):
        page = connection.execute("MATCH (b:Company) WHERE id(b) >= $low AND id(b) < $high "
                                  "MATCH (a)-[r:OWNS|CONTROLS]->(b) RETURN id(a) AS a, id(b) AS b, type(r) AS t",
                                  {"low": low, "high": low + EDGE_PAGE})
        for row in page:
            walks[row["b"]].append(row["a"])
            if row["t"] == "OWNS":
                owns[row["b"]].append(row["a"])
    connection.close()
    companies = set(number_of)
    direct = {child: len(set(owners)) for child, owners in owns.items()}
    chains, _ = walk_counts(owns, set().union(*owns.values()) | companies, 6)
    _, deepest = walk_counts(walks, set().union(*walks.values()) | companies, 10)
    by_owners = sorted(direct, key=lambda node: (-direct[node], number_of[node]))[:args.top]
    by_chains = sorted(chains, key=lambda node: (-chains[node], number_of[node]))[:args.top]
    by_depth = sorted(deepest, key=lambda node: (-deepest[node], -chains.get(node, 0), number_of[node]))[:args.top]
    pool = set(sorted(chains, key=lambda node: -chains[node])[:args.top * 10]) | set(by_owners)
    cost = {node: upward(owns, node, 6) * (1 + upward(owns, node, 5, companies)) for node in pool}
    by_cost = sorted(cost, key=lambda node: (-cost[node], number_of[node]))[:args.top]
    verdicts = set()
    for path in args.verdicts:
        with open(path, newline="") as handle:
            verdicts |= {row["number"] for row in csv.DictReader(handle, delimiter="\t")}
    reasons = defaultdict(list)
    for label, nodes in (("owners", by_owners), ("chains", by_chains), ("depth", by_depth), ("one_away_cost", by_cost)):
        for node in nodes:
            reasons[number_of[node]].append(label)
    for number in verdicts:
        reasons[number].append("verdict")
    output = {
        "database": str(args.database),
        "rule": (f"top {args.top} companies by distinct direct OWNS owners; top {args.top} by OWNS walks of 1 to 6 hops upward; "
                 f"top {args.top} by the deepest upward OWNS|CONTROLS walk (capped at 10, ties by walks); top {args.top} by "
                 f"distinct owners within 6 hops times (1 + companies within 5 hops) over the {args.top * 10} with most walks "
                 f"and the top by owners; every company in {', '.join(str(p) for p in args.verdicts)}"),
        "counts": {"owners": len(by_owners), "chains": len(by_chains), "depth": len(by_depth), "one_away_cost": len(by_cost),
                   "verdict": len(verdicts), "union": len(reasons)},
        "maxima": {"owners": direct[by_owners[0]] if by_owners else 0, "chains": chains[by_chains[0]] if by_chains else 0,
                   "depth": deepest[by_depth[0]] if by_depth else 0, "one_away_cost": cost[by_cost[0]] if by_cost else 0},
        "numbers": {number: sorted(set(labels)) for number, labels in sorted(reasons.items())},
    }
    Path(args.output).parent.mkdir(parents=True, exist_ok=True)
    Path(args.output).write_text(json.dumps(output, indent=1))
    print(json.dumps({key: output[key] for key in ("rule", "counts", "maxima")}, indent=1))


def sample(args):
    import random
    numbers = all_company_numbers(args.database)
    chosen = sorted(random.Random(args.seed).sample(numbers, min(args.size, len(numbers))))
    output = {"database": str(args.database), "rule": f"{len(chosen)} companies drawn at random (seed {args.seed}) from all {len(numbers)}",
              "counts": {"random": len(chosen)}, "maxima": {}, "numbers": {number: ["random"] for number in chosen}}
    Path(args.output).parent.mkdir(parents=True, exist_ok=True)
    Path(args.output).write_text(json.dumps(output, indent=1))
    print(output["rule"])


def run(args):
    overrides = dict(item.split("=", 1) for item in args.override)
    statements = statement_texts(overrides)
    if args.only:
        statements = {name: statements[name] for name in args.only.split(",")}
    if args.numbers == "all":
        numbers = all_company_numbers(args.database)
    else:
        numbers = list(json.loads(Path(args.numbers).read_text())["numbers"])
    if args.limit:
        numbers = numbers[:args.limit]
    total = edge_total(args.database)
    Path(args.output).parent.mkdir(parents=True, exist_ok=True)
    started = time.monotonic()
    done = 0
    with open(args.output, "w") as out, multiprocessing.get_context("spawn").Pool(args.workers, init_worker, (args.database, args.timeout, statements, total)) as pool:
        out.write(json.dumps({"meta": {"database": str(args.database), "statements": statements, "overrides": overrides,
                                       "numbers": len(numbers), "total": total, "timeout_s": args.timeout,
                                       "command": " ".join(sys.argv)}}, ensure_ascii=False) + "\n")
        for record in pool.imap_unordered(sweep_one, numbers, chunksize=args.chunk):
            out.write(json.dumps(record, ensure_ascii=False) + "\n")
            done += 1
            if done % 200 == 0:
                out.flush()
                print(f"{done}/{len(numbers)} {time.monotonic() - started:.0f}s", flush=True)
    print(f"done {done} in {time.monotonic() - started:.0f}s")


def load_run(path):
    with open(path) as handle:
        meta = json.loads(handle.readline())["meta"]
        records = {}
        for line in handle:
            if not line.endswith("\n"):
                break
            record = json.loads(line)
            records[record["number"]] = record["results"]
    return meta, records


def report(args):
    lines = [f"command: python3 scripts/budget_sweep.py report {' '.join(sys.argv[2:])}", ""]
    lines.append("how the sweep set was chosen:")
    for path in args.selection:
        selection = json.loads(Path(path).read_text())
        lines.append(f"  {selection['database']}: {selection['rule']}")
        lines.append(f"    counts {json.dumps(selection['counts'])}; largest values {json.dumps(selection['maxima'])}")
    lines.append("")
    for label, path in zip(args.labels, args.runs):
        meta, records = load_run(path)
        lines.append(f"run {label}: {path}")
        lines.append(f"  store {meta['database']}, companies {len(records)} of {meta['numbers']}, statement timeout {meta['timeout_s']} s, "
                     f"overrides {json.dumps(meta['overrides'])}")
        lines.append(f"  run command: {meta['command']}")
        status = defaultdict(Counter)
        slowest = {}
        failures = []
        for number, results in records.items():
            for name, entry in results.items():
                status[name][entry["s"]] += 1
                if name not in slowest or entry["ms"] > slowest[name][0]:
                    slowest[name] = (entry["ms"], number)
                if entry["s"] != "ok":
                    failures.append((name, number, entry["s"], entry["err"], entry["ms"]))
        lines.append(f"  {'statement':32} {'ok':>8} {'budget':>7} {'timeout':>8} {'error':>6}  slowest")
        for name in meta["statements"]:
            counts = status[name]
            ms, number = slowest.get(name, (0, "-"))
            lines.append(f"  {name:32} {counts['ok']:>8} {counts['budget']:>7} {counts['timeout']:>8} {counts['error']:>6}  {ms / 1000:.2f} s ({number})")
        slow = sorted(((entry["ms"], name, number) for number, results in records.items() for name, entry in results.items()
                       if entry["s"] == "ok" and entry["ms"] >= SLOW_MS), reverse=True)
        lines.append(f"  successful runs at or over {SLOW_MS / 1000:.0f} s: {len(slow)}")
        for ms, name, number in slow[:args.show]:
            lines.append(f"    {name} {number} {ms / 1000:.2f} s")
        lines.append(f"  every failing statement and company ({len(failures)}):")
        for name, number, kind, error, ms in sorted(failures):
            lines.append(f"    {name} {number} {kind} after {ms / 1000:.2f} s: {error}")
        lines.append("")
    for pair in args.compare:
        before_label, after_label = pair.split(":")
        before_meta, before = load_run(args.runs[args.labels.index(before_label)])
        after_meta, after = load_run(args.runs[args.labels.index(after_label)])
        names = [name for name in after_meta["statements"] if name in before_meta["statements"]]
        lines.append(f"before/after: {before_label} vs {after_label}, statements {', '.join(names)}")
        for name in names:
            same = same_rows = differ = fixed = still = missing = 0
            notes = []
            for number, results in before.items():
                old = results.get(name)
                new = after.get(number, {}).get(name)
                if new is None:
                    missing += 1
                    continue
                if old["s"] == "ok":
                    if new["s"] == "ok" and new["h"] == old["h"]:
                        same += 1
                        same_rows += old["n"] > 0
                    else:
                        differ += 1
                        notes.append(f"    DIFFERS {number}: before {old.get('rows', old['h'])} after {new.get('rows', new.get('err', new.get('h')))}")
                elif new["s"] == "ok":
                    fixed += 1
                    notes.append(f"    FIXED {number}: before {old['s']}, after {new['n']} rows {json.dumps(new.get('rows'), ensure_ascii=False)} in {new['ms'] / 1000:.2f} s")
                else:
                    still += 1
                    notes.append(f"    STILL FAILS {number}: {new['s']} {new['err']}")
            lines.append(f"  {name}: identical rows where before succeeded {same} (of which {same_rows} return at least one row); different {differ}; failed before and succeed now {fixed}; "
                         f"still failing {still}; not in the after run {missing}")
            lines.extend(notes[:args.show])
            before_ms = sorted(r[name]["ms"] for r in before.values() if name in r and r[name]["s"] == "ok")
            after_ms = sorted(r[name]["ms"] for n, r in after.items() if name in r and r[name]["s"] == "ok")
            if before_ms and after_ms:
                lines.append(f"  {name} time: before median {before_ms[len(before_ms) // 2]:.1f} ms, max {before_ms[-1] / 1000:.2f} s; "
                             f"after median {after_ms[len(after_ms) // 2]:.1f} ms, max {after_ms[-1] / 1000:.2f} s")
        lines.append("")
    for line in args.note:
        lines.append(line)
    Path(args.output).write_text("\n".join(lines).rstrip() + "\n")
    print("\n".join(lines))


def main():
    parser = argparse.ArgumentParser()
    commands = parser.add_subparsers(dest="command", required=True)
    choose = commands.add_parser("select")
    choose.add_argument("--database", type=Path, required=True)
    choose.add_argument("--top", type=int, default=2000)
    choose.add_argument("--verdicts", nargs="*", default=[])
    choose.add_argument("--output", required=True)
    draw = commands.add_parser("sample")
    draw.add_argument("--database", type=Path, required=True)
    draw.add_argument("--size", type=int, default=5000)
    draw.add_argument("--seed", type=int, default=7)
    draw.add_argument("--output", required=True)
    sweep = commands.add_parser("run")
    sweep.add_argument("--database", type=Path, required=True)
    sweep.add_argument("--numbers", default="all")
    sweep.add_argument("--workers", type=int, default=4)
    sweep.add_argument("--timeout", type=float, default=120)
    sweep.add_argument("--chunk", type=int, default=16)
    sweep.add_argument("--limit", type=int, default=0)
    sweep.add_argument("--only", default="")
    sweep.add_argument("--override", action="append", default=[])
    sweep.add_argument("--output", required=True)
    summary = commands.add_parser("report")
    summary.add_argument("--runs", nargs="+", required=True)
    summary.add_argument("--labels", nargs="+", required=True)
    summary.add_argument("--selection", nargs="*", default=[])
    summary.add_argument("--compare", nargs="*", default=[])
    summary.add_argument("--note", nargs="*", default=[])
    summary.add_argument("--show", type=int, default=200)
    summary.add_argument("--output", default=str(ROOT / "results" / "budget_sweep.txt"))
    args = parser.parse_args()
    {"select": select, "sample": sample, "run": run, "report": report}[args.command](args)


if __name__ == "__main__":
    main()
