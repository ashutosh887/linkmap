import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import diff_lib as lib

OUT = lib.ROOT / "results" / "diff_repros.txt"
CHAIN_SETUP = lambda n: [
    {"stmt": "UNWIND range(1, $n) AS i CREATE (:Ch {i: i})", "params": {"n": n}},
    {"stmt": "CREATE INDEX ch_i FOR (c:Ch) ON (c.i)"},
    {"stmt": "UNWIND range(1, $n - 1) AS i MATCH (a:Ch {i: i}), (b:Ch {i: i + 1}) CREATE (a)-[:NEXT]->(b)", "params": {"n": n}},
]
K9 = [{"stmt": "UNWIND range(1, 9) AS i CREATE (:K {i: i})"}, {"stmt": "MATCH (a:K), (b:K) WHERE a <> b CREATE (a)-[:E]->(b)"}]
FT = [{"stmt": "CREATE FULLTEXT INDEX t FOR (n:T) ON EACH [n.s]"}, {"stmt": "CREATE (:T {s: 'bank saderat plc'}), (:T {s: 'bank melli'})"}]

REPROS = [
    ("tz-offset", [], "WITH datetime('2024-03-09T12:00:00[Europe/London]') + duration('P30D') AS added, datetime('2024-04-08T12:00:00[Europe/London]') AS typed RETURN added, typed, added = typed AS equal, added.epochSeconds - typed.epochSeconds AS secondsApart"),
    ("tz-gap", [], "RETURN datetime('2024-03-10T01:30:00[America/New_York]') + duration('PT1H') AS dt"),
    ("tz-fallback", [], "RETURN datetime('2024-11-03T01:30:00-04:00[America/New_York]') + duration('PT1H') AS dt"),
    ("tz-truncate", [], "RETURN datetime.truncate('day', datetime('2024-03-10T12:00:00[America/New_York]')) AS truncated, datetime('2024-03-10T00:00:00[America/New_York]') AS typed"),
    ("tz-between", [], "RETURN duration.between(datetime('2024-03-09T12:00:00[America/New_York]'), datetime('2024-03-10T12:00:00[America/New_York]')) AS d"),
    ("tz-ambiguous", [], "RETURN datetime('2024-11-03T01:30:00[America/New_York]') AS dt"),
    ("month-end-between", [], "RETURN duration.between(date('2024-01-31'), date('2024-02-29')) AS forward, duration.between(date('2024-02-29'), date('2024-01-31')) AS backward, duration.inMonths(date('2024-01-31'), date('2024-02-29')) AS months"),
    ("leap-second", [], "RETURN time('23:59:60Z') AS t, localtime('23:59:60') + duration('PT1S') AS next"),
    ("trail-blowup", K9, "MATCH (a:K {i: 1})-[:E*]->(b) RETURN count(*) AS n"),
    ("wasm-stack-varlength", CHAIN_SETUP(430), "MATCH (a:Ch {i: 1})-[:NEXT*]->(b) RETURN count(b) AS n"),
    ("wasm-stack-varlength-bounded", CHAIN_SETUP(430), "MATCH (a:Ch {i: 1})-[:NEXT*1..500]->(b) RETURN count(b) AS n"),
    ("group-keys-guard", [], "UNWIND range(1, 3000000) AS i WITH i AS k, count(*) AS c RETURN count(*) AS groups"),
    ("param-nesting", [], "RETURN size($deep) AS n"),
    ("flat-or-600", [], "UNWIND [599] AS x RETURN " + " OR ".join(f"x = {i}" for i in range(600)) + " AS hit"),
    ("fulltext-phrase", FT, "CALL db.index.fulltext.queryNodes('t', '\"bank saderat\"') YIELD node RETURN node.s AS s"),
    ("fulltext-minus", FT, "CALL db.index.fulltext.queryNodes('t', 'bank -melli') YIELD node RETURN node.s AS s"),
]
PARAMS = {"param-nesting": {"deep": json.loads("[" * 130 + "1" + "]" * 130)}}


def main():
    lib.WORK.mkdir(parents=True, exist_ok=True)
    lines = ["command: /tmp/lmvenv/bin/python scripts/diff_repros.py",
             f"engines: Relate CLI ({lib.relate_version()}) on a fresh store per repro, Relate WASM 1.5.0 under Node, Neo4j 2026.10.2 Community over Bolt",
             "every minimal repro in planning/RELATE-BUGHUNT.md, run on all three engines", ""]
    driver, info = lib.start_neo4j(fresh=True)
    try:
        for name, setup, stmt in REPROS:
            params = PARAMS.get(name)
            store = lib.WORK / f"repro-{name}.rl"
            store.unlink(missing_ok=True)
            for step in setup:
                lib.cli_run(store, step["stmt"], step.get("params"), read_only=False)
            if not setup:
                lib.cli_run(store, "RETURN 1", read_only=False)
            started = time.time()
            cli = lib.cli_run(store, stmt, params, timeout=20, guard_gb=6)
            wasm = lib.wasm_run(setup, [{"stmt": stmt, "params": params}], timeout=60)[0]
            driver.execute_query("MATCH (n) DETACH DELETE n")
            for idx in ("t", "ch_i"):
                driver.execute_query(f"DROP INDEX {idx} IF EXISTS")
            for step in setup:
                driver.execute_query(step["stmt"], step.get("params") or {})
            driver.execute_query("CALL db.awaitIndexes(120)")
            neo = lib.neo4j_run(driver, stmt, params, timeout=30)
            lines.append(f"[{name}] {stmt[:300]}" + (" (+ a list parameter nested 130 deep)" if params else ""))
            if setup:
                lines.append("  setup: " + " ; ".join(s["stmt"] for s in setup)[:400])
            for label, r in (("relate cli", cli), ("relate wasm", wasm), ("neo4j", neo)):
                body = r.get("error") or json.dumps(r.get("rows"), default=str)
                extra = ""
                if label == "relate cli" and r.get("footprint_gb") is not None:
                    extra = f"  [peak footprint {r['footprint_gb']} GB, {r['ms'] / 1000:.1f} s]"
                if label == "neo4j":
                    extra = f"  [{r['ms'] / 1000:.1f} s]"
                lines.append(f"  {label:12} {body[:400]}{extra}")
            lines.append("")
            store.unlink(missing_ok=True)
            print(lines[-5:], flush=True)
    finally:
        driver.close()
        lib.stop_neo4j()
        OUT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
