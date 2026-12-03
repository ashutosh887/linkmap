import json
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path
import os

os.environ.setdefault("RELATE_MAX_ROWS", "0")

sys.path.insert(0, str(Path(__file__).resolve().parent))
import diff_lib as lib

OUT = lib.ROOT / "results" / "diff_queries.txt"
RAW = lib.WORK / "queries_raw.json"
QUERIES = lib.ROOT / "queries"
FIXTURE_SH = lib.ROOT / "scripts" / "relate_fixture.sh"
FIXTURES = lib.ROOT / "data" / "work" / "fixture"
LV = lib.ROOT / "linkmap-lv.rl"
LV_NUMBERS = ["40003134620", "40203499463"]
ENV = lib.ROOT / "data" / "work" / "aura" / "local-queries.env"
VECTOR_PROP = re.compile(r", `(?:vec|name_vec)`: vector\([^)]*\)[^)]*\)")
BUYERS = [{"key": "b1", "name": "Buyer one"}]
AWARDS = [{"buyer": "b1", "source": "s", "notice": "n1", "title": "t", "award_date": "2024-01-01", "amount": 1.5,
           "currency": "GBP", "suppliers_on_award": 1, "suppliers": [{"number": "x", "name": "X Ltd"}]}]
CONTRACTS_CHECK = "MATCH (b:Buyer)-[:AWARDED]->(a:Award)-[r:AWARDED_TO]->(c:Company) RETURN b.key AS buyer, a.notice AS notice, a.amount AS amount, r.name_on_notice AS name, c.number AS number"


def fixture_statements():
    text = FIXTURE_SH.read_text()
    out = {}
    for name, body in re.findall(r'--database "\$out/(\w+)\.rl".*?<<\'CYPHER\'\n(.*?)\nCYPHER', text, re.S):
        out[name] = [line.rstrip().rstrip(";") for line in body.splitlines() if line.strip()]
    return out


def params_for(text, number):
    names = set(re.findall(r"\$([A-Za-z_]+)", text))
    values = {"number": number, "lei": "x", "text": "x", "q": "x", "exact": "x", "prefix": "x*", "fuzzy": "x~",
              "date": "2024-01-01", "window": 30, "awards": AWARDS, "buyers": BUYERS}
    return {k: values[k] for k in names} or None


def split_script(text):
    return [part.strip() for part in text.split(";") if part.strip()]


def neo4j_reset(driver):
    with driver.session() as session:
        session.run("MATCH (n) CALL (n) { DETACH DELETE n } IN TRANSACTIONS OF 20000 ROWS").consume()
    for record in driver.execute_query("SHOW CONSTRAINTS YIELD name").records:
        driver.execute_query(f"DROP CONSTRAINT `{record['name']}` IF EXISTS")
    for record in driver.execute_query("SHOW INDEXES YIELD name, type WHERE type <> 'LOOKUP'").records:
        driver.execute_query(f"DROP INDEX `{record['name']}` IF EXISTS")


def neo4j_load(driver, statements):
    for stmt in statements:
        driver.execute_query(VECTOR_PROP.sub("", stmt))
    driver.execute_query("CALL db.awaitIndexes(120)")


def plan():
    fixtures = fixture_statements()
    tests = []
    for path in sorted(QUERIES.glob("*.cypher")):
        text = path.read_text().strip()
        name = path.stem
        if name == "contracts_import":
            tests.append({"name": name, "store": "main", "setup": [{"stmt": s, "params": params_for(s, "x")} for s in split_script(text)],
                          "stmt": CONTRACTS_CHECK, "params": None, "number": "x"})
            continue
        store = "global" if name.startswith("global_") else "main"
        tests.append({"name": name, "store": store, "setup": [], "stmt": text, "params": params_for(text, "x"), "number": "x"})
    return fixtures, tests


def cli_fixture(test):
    store = FIXTURES / f"{test['store']}.rl"
    if not test["setup"]:
        return lib.cli_run(store, test["stmt"], test["params"], timeout=60)
    copy = lib.WORK / f"queries-{test['name']}.rl"
    shutil.copyfile(store, copy)
    try:
        for step in test["setup"]:
            res = lib.cli_run(copy, step["stmt"], step["params"], read_only=False, timeout=60)
            if res.get("error"):
                return {"error": f"setup: {res['error']}"}
        return lib.cli_run(copy, test["stmt"], test["params"], timeout=60)
    finally:
        copy.unlink(missing_ok=True)


def main():
    lib.WORK.mkdir(parents=True, exist_ok=True)
    started = time.time()
    fixtures, tests = plan()
    cli = [cli_fixture(t) for t in tests]
    wasm = []
    for store in ("main", "global"):
        group = [i for i, t in enumerate(tests) if t["store"] == store]
        plain = [i for i in group if not tests[i]["setup"]]
        setup = [{"stmt": s} for s in fixtures[store]]
        got = lib.wasm_run(setup, [{"stmt": tests[i]["stmt"], "params": tests[i]["params"]} for i in plain], timeout=60)
        for k, i in enumerate(plain):
            wasm.append((i, got.get(k)))
        for i in group:
            if tests[i]["setup"]:
                got = lib.wasm_run(setup + tests[i]["setup"], [{"stmt": tests[i]["stmt"], "params": tests[i]["params"]}], timeout=60)
                wasm.append((i, got.get(0)))
    wasm = dict(wasm)
    neo = {}
    lv_rows = []
    driver, info = lib.start_neo4j(fresh=True)
    try:
        for store in ("main", "global"):
            neo4j_reset(driver)
            neo4j_load(driver, fixtures[store])
            for i, t in enumerate(tests):
                if t["store"] == store and not t["setup"]:
                    neo[i] = lib.neo4j_run(driver, t["stmt"], t["params"], timeout=60)
            for i, t in enumerate(tests):
                if t["store"] == store and t["setup"]:
                    neo4j_reset(driver)
                    neo4j_load(driver, fixtures[store])
                    for step in t["setup"]:
                        res = lib.neo4j_run(driver, step["stmt"], step["params"], timeout=60, write=True)
                        if res.get("error"):
                            neo[i] = {"error": f"setup: {res['error']}"}
                    if i not in neo:
                        neo[i] = lib.neo4j_run(driver, t["stmt"], t["params"], timeout=60)
        neo4j_reset(driver)
        ENV.parent.mkdir(parents=True, exist_ok=True)
        ENV.write_text(f"NEO4J_URI=http://localhost:{lib.HTTP_PORT}\nNEO4J_USERNAME=neo4j\nNEO4J_PASSWORD={lib.PASSWORD}\nNEO4J_DATABASE=neo4j\n")
        ENV.chmod(0o600)
        push = subprocess.run([sys.executable, str(lib.ROOT / "scripts" / "bolt" / "aura_push.py"), "--env", str(ENV), "--source", str(LV), "--drop-vectors"], capture_output=True, text=True)
        push_line = next((line for line in push.stdout.splitlines() if line.startswith("counts match")), f"push exit {push.returncode}: {push.stderr[-300:]}")
        real = [t for t in tests if t["store"] == "main" and not t["setup"] and not t["name"].startswith("contracts_")]
        for t in real:
            numbers = LV_NUMBERS if "$number" in t["stmt"] else [None]
            for number in numbers:
                params = params_for(t["stmt"], number)
                c = lib.cli_run(LV, t["stmt"], params, timeout=180)
                n = lib.neo4j_run(driver, t["stmt"], params, timeout=180)
                lv_rows.append({"name": t["name"], "number": number, "cli": c, "neo4j": n,
                                "status": lib.compare(c, n, lib.has_order_by(t["stmt"]))[0]})
                print("lv", t["name"], number, lv_rows[-1]["status"], flush=True)
    finally:
        driver.close()
        lib.stop_neo4j()
        ENV.unlink(missing_ok=True)
    meta = {"version": lib.relate_version(), "neo4j": f"{info['neo4j_version']} {info['neo4j_edition']}", "push": push_line, "wall": time.time() - started}
    RAW.write_text(json.dumps({"tests": tests, "cli": cli, "wasm": wasm, "neo4j": neo, "lv": lv_rows, "meta": meta}, default=str, indent=1))
    render(json.loads(RAW.read_text()), "/tmp/lmvenv/bin/python scripts/diff_queries.py")


def render(raw, command):
    tests, cli, neo, lv_rows, meta = raw["tests"], raw["cli"], raw["neo4j"], raw["lv"], raw["meta"]
    wasm = raw["wasm"]
    for i, r in enumerate(lv_rows):
        r["status"] = lib.compare(r["cli"], r["neo4j"], lib.has_order_by(r["stmt"] if "stmt" in r else next(t["stmt"] for t in tests if t["name"] == r["name"])))[0]

    def tally(pairs):
        counts = {}
        for p in pairs:
            counts[p] = counts.get(p, 0) + 1
        return ", ".join(f"{k} {v}" for k, v in sorted(counts.items()))

    fx = []
    for i, t in enumerate(tests):
        ordered = lib.has_order_by(t["stmt"])
        fx.append((lib.compare(cli[i], neo.get(str(i)) or {"error": "not run"}, ordered)[0], lib.compare(wasm.get(str(i)) or {"error": "not run"}, cli[i], ordered)[0]))
    lines = [
        f"command: {command}",
        f"engines: Relate CLI ({meta['version']}) read-only; Relate WASM 1.5.0 under Node; Neo4j {meta['neo4j']} over Bolt",
        f"part 1: every statement in queries/ ({len(tests)} files) on the schema fixtures of scripts/relate_fixture.sh (one node per label, every property 'x' or 0): global_* on global.rl, the rest on main.rl; contracts_import runs its five statements on a copy and is compared by reading back what it wrote; Neo4j gets the same CREATE statements without the INT8 vector properties, which Community cannot store",
        f"part 2: real data: every queries/ statement except global_* and contracts_* on linkmap-lv.rl ({LV.stat().st_size:,} bytes) with the Relate CLI, and on the same store pushed to Neo4j with scripts/bolt/aura_push.py --drop-vectors ({meta['push']}); statements taking $number run for {', '.join(LV_NUMBERS)}",
        "rows compared order-insensitively unless the final RETURN has ORDER BY; floats to 1e-9 relative",
        f"wall time of the run: {meta['wall']:.0f} s",
        "",
        f"part 1 cli vs neo4j: {tally(a for a, _ in fx)}",
        f"part 1 wasm vs cli: {tally(b for _, b in fx)}",
        f"part 2 cli vs neo4j: {tally(r['status'] for r in lv_rows)}",
        "",
        "part 1, every file where a pair differs or errors:",
    ]

    def body(r):
        if r is None:
            return "not run"
        return ("ERROR " + r["error"].replace("\n", " ")[:300]) if r.get("error") else json.dumps(r.get("rows"), default=str)[:300]

    for i, t in enumerate(tests):
        a, b = fx[i]
        if a == "match" and b == "match":
            continue
        lines.append(f"[{t['name']}] ({t['store']}.rl) cli vs neo4j: {a}; wasm vs cli: {b}")
        for label, r in (("cli", cli[i]), ("wasm", wasm.get(str(i))), ("neo4j", neo.get(str(i)))):
            lines.append(f"  {label:6} {body(r)}")
    lines.append("")
    lines.append("part 2, every statement and company where the CLI and Neo4j differ or error:")
    for r in lv_rows:
        if r["status"] == "match":
            continue
        lines.append(f"[{r['name']}] number {r['number']}: {r['status']}")
        for label in ("cli", "neo4j"):
            lines.append(f"  {label:6} {body(r[label])}")
    lines.append("")
    lines.append("part 2 rows per statement (cli / neo4j):")
    for r in lv_rows:
        lines.append(f"  {r['name']:36} {str(r['number']):12} {len(r['cli'].get('rows') or []):>6} / {len(r['neo4j'].get('rows') or []):>6}  {r['status']}  cli {r['cli'].get('ms', 0) / 1000:.1f} s, neo4j {r['neo4j'].get('ms', 0) / 1000:.1f} s")
    OUT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    if "--render" in sys.argv:
        render(json.loads(RAW.read_text()), "/tmp/lmvenv/bin/python scripts/diff_queries.py --render (rows from data/work/bughunt/queries_raw.json, written by a full run of scripts/diff_queries.py; comparison redone in code)")
    else:
        main()
