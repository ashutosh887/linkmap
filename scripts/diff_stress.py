import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import diff_lib as lib

OUT = lib.ROOT / "results" / "diff_stress.txt"
RAW = lib.WORK / "stress_raw.json"
STORE = lib.WORK / "stress.rl"
CHAIN = 3000

SETUP = [
    {"stmt": "CREATE INDEX ch_i FOR (n:Ch) ON (n.i)"},
    {"stmt": "UNWIND range(1, $n) AS i CREATE (:Ch {i: i})", "params": {"n": CHAIN}},
    {"stmt": "UNWIND range(1, $n - 1) AS i MATCH (a:Ch {i: i}), (b:Ch {i: i + 1}) CREATE (a)-[:NEXT {w: 1}]->(b)", "params": {"n": CHAIN}},
    {"stmt": "UNWIND range(1, 9) AS i CREATE (:K {i: i})"},
    {"stmt": "MATCH (a:K), (b:K) WHERE a <> b CREATE (a)-[:E]->(b)"},
    {"stmt": "UNWIND range(1, 20000) AS i CREATE (:Leaf {i: i})"},
    {"stmt": "CREATE (:Hub {i: 0})"},
    {"stmt": "MATCH (h:Hub), (l:Leaf) CREATE (h)-[:HAS]->(l)"},
]

TESTS = []


def s(stmt, params=None, note="", neo4j=True, timeout=30):
    TESTS.append({"id": f"S{len(TESTS) + 1:02d}", "stmt": stmt, "params": params, "note": note, "neo4j": neo4j, "timeout": timeout})


s("MATCH (a:Ch {i: 1}) MATCH p = (a)-[:NEXT*]->(b) RETURN max(length(p)) AS longest", note="unbounded var-length down a 3,000-node chain")
s("MATCH (a:Ch {i: 1}), (b:Ch {i: 3000}) MATCH p = shortestPath((a)-[:NEXT*]->(b)) RETURN length(p) AS len", note="shortestPath over 2,999 hops")
s("MATCH (a:Ch {i: 1}), (b:Ch {i: 3000}) MATCH p = shortestPath((a)-[:NEXT*]-(b)) RETURN length(p) AS len", note="undirected shortestPath over 2,999 hops")
s("MATCH p = SHORTEST 1 (a:Ch {i: 1})-[:NEXT]->+(b:Ch {i: 3000}) RETURN length(p) AS len", note="SHORTEST 1 over 2,999 hops")
s("MATCH (a:Ch {i: 1})-[:NEXT*1..500]->(b) RETURN count(b) AS n", note="explicit bound at the default limit")
s("MATCH (a:Ch {i: 1})-[:NEXT]->{1,500}(b) RETURN count(b) AS n", note="quantified bound at the default limit")
s("MATCH (a:Ch {i: 1}) MATCH p = (a)-[:NEXT*]->(b:Ch {i: 3000}) RETURN reduce(s = 0, r IN relationships(p) | s + r.w) AS total", note="reduce over a 2,999-relationship path")
s("MATCH (a:Ch {i: 1}) MATCH p = (a)-[:NEXT*]->(b:Ch {i: 3000}) RETURN size([n IN nodes(p) | n.i]) AS n", note="list comprehension over a 3,000-node path")
s("MATCH (a:Ch {i: 1}) MATCH p = (a)-[:NEXT*]->(b:Ch {i: 3000}) RETURN p", note="return a 2,999-hop path")
s("MATCH (a:Ch {i: 1}) RETURN EXISTS { (a)-[:NEXT*]->(:Ch {i: 3000}) } AS reach", note="EXISTS over a long unbounded pattern")
s("MATCH (a:Ch {i: 1}) RETURN COUNT { (a)-[:NEXT*]->() } AS n", note="COUNT over a long unbounded pattern")
s("MATCH (a:K {i: 1}) MATCH p = (a)-[:E*1..6]->(b) RETURN count(p) AS n", note="paths up to 6 hops in a complete 9-node graph")
s("MATCH (a:K {i: 1}) MATCH p = (a)-[:E*]->(b) RETURN count(p) AS n", note="unbounded trails in a complete 9-node graph", timeout=30)
s("MATCH (a:K {i: 1}), (b:K {i: 2}) MATCH p = allShortestPaths((a)-[:E*]-(b)) RETURN count(p) AS n", note="allShortestPaths in a complete graph")
s("MATCH (h:Hub)-[:HAS]->(l) RETURN count(l) AS n, sum(l.i) AS s", note="20,000-way fan-out")
s("MATCH (h:Hub)-[:HAS]->(l) RETURN collect(l) AS all", note="collect 20,000 nodes")
s("MATCH (l:Leaf) WITH l ORDER BY l.i DESC SKIP 19990 RETURN collect(l.i) AS last", note="deep SKIP")
s("MATCH (a:Leaf), (b:Leaf) WHERE a.i < 300 AND b.i < 300 RETURN count(*) AS n", note="90,000-row cartesian product")
s("MATCH (a:Leaf), (b:Leaf) RETURN count(*) AS n", note="400M-row cartesian product (timeout check)", neo4j=False, timeout=20)
s("RETURN size(range(1, 10000000)) AS n", note="10M-element list")
s("RETURN size(range(1, 100000000)) AS n", note="100M-element list (expression memory guard)", neo4j=False)
s("RETURN size(reduce(s = 'x', i IN range(1, 28) | s + s)) AS n", note="string doubled 28 times (256 MiB)", neo4j=False)
s("RETURN reduce(s = 0, i IN range(1, 5000000) | s + i) AS n", note="reduce over 5M elements")
s("UNWIND range(1, 2000000) AS i WITH i WHERE i % 2 = 0 RETURN count(*) AS n", note="UNWIND 2M rows")
s("UNWIND range(1, 300000) AS i RETURN i ORDER BY i DESC LIMIT 1", note="sort 300k rows")
s("RETURN " + "[" * 400 + "1" + "]" * 400 + " AS deep", note="list literal nested 400 deep")
s("RETURN " + "(" * 450 + "1" + ")" * 450 + " AS deep", note="parentheses nested 450 deep")
s("RETURN " + " + ".join(["1"] * 5000) + " AS long", note="5,000-term sum expression")
s("RETURN size($l) AS n, $l[999999] AS last", params={"l": list(range(1000000))}, note="1M-element list parameter")
s("RETURN size($s) AS n", params={"s": "x" * 3000000}, note="3 MB string parameter")
s("RETURN $deep IS NOT NULL AS ok", params={"deep": json.loads("[" * 450 + "1" + "]" * 450)}, note="parameter nested 450 deep")
s("RETURN $deep IS NOT NULL AS ok", params={"deep": json.loads("[" * 520 + "1" + "]" * 520)}, note="parameter nested 520 deep (over the 500 limit)", neo4j=False)
s("RETURN size('" + "y" * 3500000 + "') AS n", note="3.5 MB string literal", neo4j=False)
s("RETURN [x IN range(1, 200) | [y IN range(1, 200) | [z IN range(1, 50) | x * y * z]]][199][199][49] AS v", note="nested comprehensions, 2M values")
s("UNWIND range(1, 50000) AS i WITH collect(i) AS l UNWIND l AS x WITH x, l WHERE x IN l RETURN count(*) AS n", note="IN over a 50k list per row (quadratic)", neo4j=False, timeout=60)
s("MATCH (a:Ch {i: 1}) MATCH p = (a)-[:NEXT*0..]->(b) WITH p ORDER BY length(p) DESC LIMIT 1 RETURN length(p) AS len", note="sort 3,000 paths by length")
s("MATCH (a:Ch {i: 1500}) MATCH p = (a)-[:NEXT*]-(b) RETURN count(p) AS n", note="undirected unbounded from the middle of the chain")
s("MATCH p = (a:Ch {i: 1})-[:NEXT]->*(b:Ch {i: 3000}) RETURN length(p) AS len", note="quantified * over 2,999 hops")
s("MATCH p = (a:Ch {i: 1})((x)-[r:NEXT]->(y) WHERE r.w = 1)+(b:Ch {i: 3000}) RETURN length(p) AS len", note="QPP with inline predicate over 2,999 hops")


def main():
    lib.WORK.mkdir(parents=True, exist_ok=True)
    for path in (STORE,):
        if path.exists():
            path.unlink()
    started = time.time()
    for step in SETUP:
        res = lib.cli_run(STORE, step["stmt"], step.get("params"), read_only=False, timeout=300)
        if res.get("error"):
            raise RuntimeError(res["error"])
    cli = {}
    for i, test in enumerate(TESTS):
        cli[i] = lib.cli_run(STORE, test["stmt"], test["params"], timeout=test["timeout"], guard_gb=8)
        print("cli", test["id"], (cli[i].get("error") or json.dumps(cli[i].get("rows"))[:80]), cli[i].get("signal"), flush=True)
    wasm = lib.wasm_run(SETUP, TESTS, timeout=90)
    for i, test in enumerate(TESTS):
        print("wasm", test["id"], (wasm.get(i, {}).get("error") or json.dumps(wasm.get(i, {}).get("rows"))[:80]), flush=True)
    driver, info = lib.start_neo4j(fresh=True)
    neo = {}
    try:
        for step in SETUP:
            driver.execute_query(step["stmt"], step.get("params") or {})
        driver.execute_query("CALL db.awaitIndexes(300)")
        for i, test in enumerate(TESTS):
            if test["neo4j"]:
                neo[i] = lib.neo4j_run(driver, test["stmt"], test["params"], timeout=test["timeout"] * 2)
                print("neo4j", test["id"], (neo[i].get("error") or json.dumps(neo[i].get("rows"))[:80]), flush=True)
    finally:
        driver.close()
        lib.stop_neo4j()
    RAW.write_text(json.dumps({"tests": TESTS, "cli": cli, "wasm": wasm, "neo4j": neo}, default=str, indent=1))
    lines = [
        "command: /tmp/lmvenv/bin/python scripts/diff_stress.py",
        f"engines: Relate CLI ({lib.relate_version()}) read-only on data/work/bughunt/stress.rl with --timeout per statement; Relate WASM 1.5.0 under Node (90 s no-answer limit); Neo4j {info['neo4j_version']} {info['neo4j_edition']} (2 GB heap) where marked",
        f"data: a {CHAIN}-node NEXT chain, a complete 9-node graph (72 E edges), a hub with 20,000 HAS leaves",
        f"wall time: {time.time() - started:.0f} s",
        "",
        f"{'id':4} {'cli':38} {'cli MB':>7} {'cli ms':>8} {'wasm':38} {'wasm MB':>8} {'neo4j':30}  note",
    ]

    def cell(r):
        if r is None:
            return "-"
        if r.get("error"):
            return "ERR " + r["error"].replace("\n", " ")[:34]
        return json.dumps([list(x.values()) for x in r["rows"]], default=str)[:38]

    for i, test in enumerate(TESTS):
        c, w, n = cli[i], wasm.get(i), neo.get(i)
        lines.append(f"{test['id']:4} {cell(c):38} {(c.get('rss') or 0) / 1e6:7.0f} {c.get('ms', 0):8.0f} {cell(w):38} {((w or {}).get('wasm_memory') or 0) / 1e6:8.0f} {cell(n):30}  {test['note']}")
    lines.append("")
    lines.append("full errors:")
    for i, test in enumerate(TESTS):
        for name, r in (("cli", cli[i]), ("wasm", wasm.get(i)), ("neo4j", neo.get(i))):
            if r and r.get("error"):
                lines.append(f"  {test['id']} {name}: {r['error'][:400]}" + (f" (signal {r['signal']})" if r.get("signal") else ""))
    OUT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
