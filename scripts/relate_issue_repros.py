import argparse
import csv
import json
import os
import shutil
import socket
import subprocess
import time
import urllib.request
from base64 import b64encode
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")

ROOT = Path(__file__).resolve().parent.parent
ENV = {**os.environ, "DO_NOT_TRACK": "1"}


def run(arguments, script=None):
    completed = subprocess.run(["relate", *arguments], input=script, capture_output=True, text=True, env=ENV)
    return completed.returncode, completed.stdout, completed.stderr


def jsonl(text):
    return [json.loads(line) for line in text.splitlines() if line.startswith("{")]


def fulltext_scaling(work, sizes):
    lines = ["R1 full-text SEARCH costs the same for a term no node holds as for a common one, and grows with the index"]
    for size in sizes:
        store = work / f"ft_{size}.rl"
        build = (f"UNWIND range(1, {size}) AS i CREATE (:T {{name: 'company ' + toString(i) + ' holdings limited'}});\n"
                 "CREATE FULLTEXT INDEX t_name FOR (t:T) ON EACH [t.name];\n")
        code, out, err = run(["query", "--database", str(store), "--mode", "jsonl"], build)
        if code:
            return lines + [f"  build failed at {size}: {err.strip()[:200]}"]
        probes = ["zzqxv", "company777", "holdings"]
        script = "".join(f"MATCH (t:T) SEARCH t IN (FULLTEXT INDEX t_name FOR '{probe}' LIMIT 10) SCORE AS s RETURN count(t) AS hits;\n" for probe in probes * 3)
        code, out, err = run(["query", "--database", str(store), "--read-only", "--mode", "jsonl", "--timings"], script)
        rows = jsonl(out)
        timings = [row["timings"]["execute_ms"] for row in rows if "timings" in row]
        hits = [row["hits"] for row in rows if "hits" in row]
        per_probe = {probe: sorted(timings[i::3])[1] for i, probe in enumerate(probes)}
        lines.append(f"  {size:>9,} nodes: " + ", ".join(f"'{probe}' {per_probe[probe]:.1f} ms ({hits[i]} hits)" for i, probe in enumerate(probes)))
        store.unlink()
    lines.append("  expected: a term in no posting list answers in well under a millisecond at any size; observed: the time tracks the node count")
    return lines


def explain_missing_index():
    statement = "MATCH (t:T) SEARCH t IN (FULLTEXT INDEX no_such_index FOR 'x' LIMIT 5) SCORE AS s RETURN t"
    code, out, _ = run(["--mode", "json", "EXPLAIN " + statement])
    planned = "plan" in out
    code_run, out_run, _ = run(["--mode", "json", statement])
    error = json.loads(out_run.splitlines()[-1]).get("error", {}) if out_run.strip() else {}
    return ["R2 EXPLAIN plans a SEARCH against an index that does not exist",
            f"  EXPLAIN: exit {code}, plan returned: {planned}",
            f"  run: exit {code_run}, error code {error.get('code')!r}, kind {error.get('kind')!r}, message {error.get('message')!r}",
            "  expected: EXPLAIN reports IndexDoesNotExist (exit 6, validation_error), as the search reference lists 'Index exists: Required'"]


def unknown_property_false_positives():
    lines = ["R3 UnknownPropertyKeyWarning for keys of a computed map and for a duration field"]
    cases = [
        ("map key", "WITH {holds_over_50: true} AS b RETURN b.holds_over_50 AS v"),
        ("map in a list", "UNWIND [{controls: true}] AS b RETURN b.controls AS v"),
        ("duration field", "RETURN duration.inDays(date('2026-01-01'), date('2026-02-01')).days AS v"),
        ("node property (true positive)", "MATCH (n:T) RETURN n.missing_key AS v"),
    ]
    for label, statement in cases:
        _, out, _ = run(["--mode", "json", "EXPLAIN " + statement])
        notes = json.loads(out).get("notifications", [])
        warned = [n["description"] for n in notes if n.get("code", "").endswith("UnknownPropertyKeyWarning")]
        _, value, _ = run(["--mode", "jsonl", statement])
        lines.append(f"  {label}: warning {bool(warned)}{' (' + warned[0][:70] + ')' if warned else ''}; the statement returns {value.strip() or 'no rows'}")
    lines.append("  expected: the warning only for a property read on a node or relationship")
    return lines


def store_growth(work, size):
    store = work / "growth.rl"
    vectors = work / "vectors"
    vectors.mkdir()
    code, _, err = run(["query", "--database", str(store), "--mode", "jsonl"],
                       f"UNWIND range(1, {size}) AS i CREATE (:T {{key: i, name: 'company ' + toString(i)}});\nCREATE INDEX t_key FOR (t:T) ON (t.key);\n")
    if code:
        return ["R4 build failed: " + err[:200]]
    before = store.stat().st_size
    chunk = 15000
    paths = []
    for start in range(1, size + 1, chunk):
        path = vectors / f"v{start}.csv"
        with open(path, "w", newline="") as handle:
            writer = csv.writer(handle)
            writer.writerow(["key", "vec"])
            writer.writerows((key, " ".join(str((key * 7 + j) % 255 - 127) for j in range(128))) for key in range(start, min(start + chunk, size + 1)))
        paths.append(path)
    script = "".join(f"LOAD CSV WITH HEADERS FROM 'file:///{path.name}' AS r MATCH (t:T {{key: toInteger(r.key)}}) "
                     "SET t.vec = vector([x IN split(r.vec, ' ') | toInteger(x)], 128, INT8);\n" for path in paths)
    code, _, err = run(["query", "--database", str(store), "--mode", "jsonl", "--load-csv-dir", str(vectors)], script)
    if code:
        return ["R4 load failed: " + err[:200]]
    after = store.stat().st_size
    clone = work / "growth_clone.rl"
    run(["clone", str(store), str(clone)])
    cloned = clone.stat().st_size
    _, info, _ = run(["info", "--database", str(store)])
    wal = next((line for line in info.splitlines() if line.startswith("wal segments")), "")
    lines = ["R4 a .rl store written in place stays far larger than a clone of the same graph",
             f"  {size:,} nodes created: {before:,} bytes; after one session of {len(paths)} LOAD CSV statements setting a 128-dimension INT8 vector on each: {after:,} bytes ({wal})",
             f"  relate clone of that store: {cloned:,} bytes, so the written store is {after / cloned:.1f}x its clone",
             "  LinkMap saw the same: hybrid_search_build.py 539,656,192 bytes against 220,819,456 after relate clone; results/extension_counts.txt 344,657,920 (relate run) against 92,684,288 for the same graph",
             "  expected: a checkpoint reclaims superseded snapshot data, or relate info reports the reclaimable bytes"]
    shutil.rmtree(vectors)
    store.unlink()
    clone.unlink()
    return lines


def load_csv_limit(work):
    folder = work / "big"
    folder.mkdir()
    path = folder / "big.csv"
    with open(path, "w") as handle:
        handle.write("k,v\n")
        row = 0
        while handle.tell() < 9 * 1024 * 1024:
            handle.write(f"{row},{'x' * 100}\n")
            row += 1
    code, out, err = run(["--mode", "envelope", "--load-csv-dir", str(folder), "LOAD CSV WITH HEADERS FROM 'file:///big.csv' AS r RETURN count(r) AS n"])
    message = (json.loads(out.splitlines()[-1]).get("error", {}).get("message") if out.strip() else err.strip())
    shutil.rmtree(folder)
    return ["R5 LOAD CSV refuses a local file over 8 MiB with a message that names neither the limit nor a way past it",
            f"  a {path.name} of 9 MiB ({row:,} rows) in the --load-csv-dir folder: exit {code}, message {message!r}",
            "  expected: the message names the 8 MiB cap and the flag or setting that raises it; LinkMap splits every vector load into 15,000-row files to stay under it",
            "  relate import reads the same rows with no cap (results/relate_import_check.txt)"]


def counters_missing(work):
    lines = ["R6 the CLI's machine-readable modes carry no write counters, while the HTTP API and the WASM envelope do"]
    for mode in ("envelope", "json", "jsonl"):
        _, out, _ = run(["--mode", mode, "CREATE (:T {k: 1})"])
        lines.append(f"  --mode {mode}: {out.strip()[:150]}")
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    server = subprocess.Popen(["relate", "serve", "--database", str(work / "counters"), "--http", str(port), "--auth", "a:b"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=ENV)
    try:
        for _ in range(100):
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{port}/", timeout=1)
                break
            except OSError:
                time.sleep(0.1)
        request = urllib.request.Request(f"http://127.0.0.1:{port}/db/neo4j/query/v2", data=json.dumps({"statement": "CREATE (:T {k: 1})"}).encode(),
                                         headers={"Content-Type": "application/json", "Authorization": "Basic " + b64encode(b"a:b").decode()})
        answer = json.loads(urllib.request.urlopen(request, timeout=10).read())
        lines.append(f"  HTTP Query API, same statement: counters {json.dumps(answer.get('counters'))}")
    finally:
        server.terminate()
        server.wait()
    lines.append("  expected: the envelope carries the counters (the WASM envelope already has stats.nodes_created, which web/src/engine/engine.worker.js reads)")
    return lines


def safe_mode_unique_key(work):
    store = work / "safe.rl"
    run(["query", "--database", str(store)], "CREATE (:Company {number: '1'})-[:OWNS]->(:Company {number: '2'});\n"
        "CREATE CONSTRAINT company_number FOR (c:Company) REQUIRE c.number IS UNIQUE;\n")
    lines = ["R7 --safe refuses a lookup on a key that a uniqueness constraint covers"]
    for statement in ("MATCH (c:Company {number: '2'}) RETURN c.number AS number",
                      "MATCH (c:Company {number: '2'})<-[:OWNS]-(o:Company) RETURN o.number AS owner",
                      "MATCH (c:Company {number: '2'}) RETURN c.number AS number LIMIT 1"):
        code, out, _ = run(["--database", str(store), "--read-only", "--safe", "--mode", "envelope", statement])
        error = json.loads(out.splitlines()[-1]).get("error") if out.strip() else None
        lines.append(f"  {statement}: exit {code}" + (f", {error['message'][:95]}" if error else ", allowed"))
    lines += ["  expected: an equality match on a uniquely constrained key binds at most one node, so the read is bounded and safe mode allows it",
              "  LinkMap: --safe allows 2 of the 39 statements in queries/ as written (results/explain_gate.txt); the keyed memo statements need LIMIT appended to pass"]
    return lines


def memory_peak(store):
    if not store.exists():
        return [f"R8 skipped: {store} not found"]
    started = time.monotonic()
    completed = subprocess.run(["/usr/bin/time", "-l", "relate", "--database", str(store), "--read-only", "--mode", "envelope",
                                "MATCH (c:Company) RETURN count(c) AS n"], capture_output=True, text=True, env=ENV)
    seconds = time.monotonic() - started
    rss = next((int(line.split()[0]) for line in completed.stderr.splitlines() if "maximum resident set size" in line), 0)
    return ["R8 memory: a read-only count on LinkMap's store needs many times the file size",
            f"  {store.name} {store.stat().st_size:,} bytes; relate --read-only count(c): max RSS {rss:,} bytes ({rss / store.stat().st_size:.0f}x the file), {seconds:.1f} s",
            "  documented (Limitations: the whole graph lives in memory); it is why a Vercel Python function with relate-db could not open the store (planning/DECISIONS.md, Option A)",
            "  ask: a lazy or memory-mapped read-only open for stores that only answer keyed lookups"]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--sizes", default="10000,100000,1000000")
    parser.add_argument("--growth-nodes", type=int, default=100000)
    parser.add_argument("--output", type=Path, default=ROOT / "results" / "relate_issue_repros.txt")
    args = parser.parse_args()
    work = ROOT / "data" / "work" / "issue_repros"
    if work.exists():
        shutil.rmtree(work)
    work.mkdir(parents=True)
    version = run(["--version"])[1].splitlines()[0]
    lines = [f"command: python3 scripts/relate_issue_repros.py --sizes {args.sizes} --growth-nodes {args.growth_nodes}",
             f"Relate by Neo4j Hackathon: LinkMap. Minimal reproductions for planning/RELATE-ISSUES.md, {version}, macOS arm64; synthetic data except R8", ""]
    sections = [
        lambda: fulltext_scaling(work, [int(size) for size in args.sizes.split(",")]),
        explain_missing_index,
        unknown_property_false_positives,
        lambda: store_growth(work, args.growth_nodes),
        lambda: load_csv_limit(work),
        lambda: counters_missing(work),
        lambda: safe_mode_unique_key(work),
        lambda: memory_peak(ROOT / "linkmap.rl"),
    ]
    for section in sections:
        lines += section() + [""]
        print("\n".join(lines[-8:]), flush=True)
    shutil.rmtree(work)
    args.output.write_text("\n".join(lines))
    print("\n".join(lines))


if __name__ == "__main__":
    main()
