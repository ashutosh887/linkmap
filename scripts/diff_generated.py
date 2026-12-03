import json
import shutil
import sys
import time
from collections import Counter
from pathlib import Path
import os

os.environ.setdefault("RELATE_MAX_ROWS", "0")

sys.path.insert(0, str(Path(__file__).resolve().parent))
import diff_lib as lib
from diff_statements import TESTS
from diff_synthetic_graph import setup_statements

OUT = lib.ROOT / "results" / "diff_generated.txt"
RAW = lib.WORK / "generated_raw.json"
STORE = lib.WORK / "synthetic.rl"
PAIRS = [("cli", "neo4j"), ("wasm", "cli"), ("wasm", "neo4j")]


def build_store():
    for path in (STORE, Path(str(STORE) + ".auth-token")):
        if path.exists():
            path.unlink()
    for step in setup_statements():
        res = lib.cli_run(STORE, step["stmt"], step.get("params"), read_only=False)
        if res.get("error"):
            raise RuntimeError(f"cli setup failed: {res['error']} for {step['stmt'][:120]}")


def run_cli(tests):
    out = {}
    for i, test in enumerate(tests):
        if test["write"]:
            copy = lib.WORK / "synthetic-write.rl"
            shutil.copyfile(STORE, copy)
            out[i] = lib.cli_run(copy, test["stmt"], test["params"], read_only=False)
            copy.unlink(missing_ok=True)
        else:
            out[i] = lib.cli_run(STORE, test["stmt"], test["params"])
    return out


def run_neo4j(tests):
    driver, info = lib.start_neo4j(fresh=True)
    try:
        for step in setup_statements(neo4j=True):
            driver.execute_query(step["stmt"], step.get("params") or {})
        version = f"Neo4j {info['neo4j_version']} {info['neo4j_edition']}"
        data_steps = [st for st in setup_statements(neo4j=True) if not st["stmt"].startswith("CREATE INDEX") and " INDEX " not in st["stmt"][:30]]
        out = {}
        for i, t in enumerate(tests):
            out[i] = lib.neo4j_run(driver, t["stmt"], t["params"], write=t["write"])
            if t["write"]:
                driver.execute_query("MATCH (n) DETACH DELETE n")
                for step in data_steps:
                    driver.execute_query(step["stmt"], step.get("params") or {})
        return out, version
    finally:
        driver.close()


def status(test, a, b):
    if test["kind"] == "explain":
        ok_a, ok_b = not a.get("error"), not b.get("error")
        return ("match" if ok_a == ok_b else "error-one-side"), ""
    return lib.compare(a, b, lib.has_order_by(test["stmt"]))


def main():
    lib.WORK.mkdir(parents=True, exist_ok=True)
    started = time.time()
    build_store()
    cli = run_cli(TESTS)
    wasm = lib.wasm_run(setup_statements(), TESTS)
    neo, neo_version = run_neo4j(TESTS)
    lib.stop_neo4j()
    engines = {"cli": cli, "wasm": wasm, "neo4j": neo}
    RAW.write_text(json.dumps({"tests": TESTS, "results": {k: {str(i): v for i, v in r.items()} for k, r in engines.items()}}, default=str, indent=1))
    lines = [
        "command: /tmp/lmvenv/bin/python scripts/diff_generated.py",
        f"engines: Relate CLI ({lib.relate_version()}) on data/work/bughunt/synthetic.rl read-only (write statements on a fresh copy); "
        f"Relate WASM (@relate/relate-wasm 1.5.0 under Node {lib.subprocess.run([lib.NODE, '--version'], capture_output=True, text=True).stdout.strip()}); {neo_version} over Bolt (a read statement in a transaction rolled back; a write statement committed, then the graph wiped and reloaded)",
        "data: scripts/diff_synthetic_graph.py (40 Co, 6 Per, 40 OWNS, 3 CONTROLS; loops, a diamond, parallel edges, a self-loop, a 10-hop chain, nulls, temporal values, points, 3-d vectors; plus a 5-node S graph with tied shortest paths)",
        f"statements: {len(TESTS)} in scripts/diff_statements.py; rows compared order-insensitively unless the final RETURN has ORDER BY; floats to 1e-9 relative",
        f"wall time: {time.time() - started:.0f} s",
        "",
    ]
    tallies = {pair: Counter() for pair in PAIRS}
    detail = []
    for i, test in enumerate(TESTS):
        cells = []
        for pair in PAIRS:
            st, why = status(test, engines[pair[0]][i], engines[pair[1]][i])
            tallies[pair][st] += 1
            cells.append((pair, st, why))
        flags = [k for k in ("hang", "crash", "trap") if any(engines[e][i].get(k) for e in engines)]
        sig = engines["cli"][i].get("signal")
        if sig:
            flags.append(f"cli-signal-{sig}")
        if any(st != "match" for _, st, _ in cells) or flags:
            detail.append((i, test, cells, flags))
    for pair in PAIRS:
        lines.append(f"{pair[0]} vs {pair[1]}: " + ", ".join(f"{k} {v}" for k, v in sorted(tallies[pair].items())))
    crashes = [(e, i) for e in engines for i, r in engines[e].items() if r.get("hang") or r.get("crash") or r.get("signal")]
    lines.append(f"hangs, crashes or signals: {len(crashes)} " + " ".join(f"{e}:{TESTS[i]['id']}" for e, i in crashes))
    big = sorted(((r.get("rss") or 0, TESTS[i]["id"]) for i, r in cli.items()), reverse=True)[:3]
    lines.append("largest CLI max RSS: " + ", ".join(f"{tid} {rss / 1e6:.0f} MB" for rss, tid in big))
    wmem = max((r.get("wasm_memory") or 0, TESTS[i]["id"]) for i, r in wasm.items())
    lines.append(f"largest WASM linear memory after a statement: {wmem[1]} {wmem[0] / 1e6:.0f} MB")
    lines.append("")
    lines.append("every statement where any pair differs, errors on one side, hangs or crashes:")
    for i, test, cells, flags in detail:
        lines.append("")
        lines.append(f"[{test['id']}] {test['stmt']}" + (f"  params={json.dumps(test['params'])}" if test["params"] else "") + (f"  FLAGS {flags}" if flags else ""))
        for pair, st, why in cells:
            if st != "match":
                lines.append(f"  {pair[0]} vs {pair[1]}: {st} {why}")
        for e in engines:
            r = engines[e][i]
            if r.get("error"):
                lines.append(f"  {e} error: {r['error'][:300]}")
            else:
                lines.append(f"  {e} rows: {json.dumps(r.get('rows'), default=str)[:300]}")
    OUT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines[:16]))


if __name__ == "__main__":
    main()
