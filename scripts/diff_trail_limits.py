import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import diff_lib as lib

OUT = lib.ROOT / "results" / "diff_trail_limits.txt"
STORE = lib.WORK / "k9.rl"
QUERY = "MATCH (a:K {i: 1})-[:E*]->(b) RETURN count(*) AS n"
GUARD_GB = 6
CASES = [
    ("--timeout 2s", 2, []),
    ("--timeout 30s", 30, []),
    ("--timeout 30s --concurrent-logical-workspace-limit 1gb", 30, ["--concurrent-logical-workspace-limit", "1gb"]),
    ("--timeout 30s --expression-memory-limit 64mb", 30, ["--expression-memory-limit", "64mb"]),
    ("bounded *1..6 (control)", 30, []),
]


def main():
    STORE.unlink(missing_ok=True)
    lib.cli_run(STORE, "UNWIND range(1, 9) AS i CREATE (:K {i: i})", read_only=False)
    lib.cli_run(STORE, "MATCH (a:K), (b:K) WHERE a <> b CREATE (a)-[:E]->(b)", read_only=False)
    lines = ["command: /tmp/lmvenv/bin/python scripts/diff_trail_limits.py",
             f"engine: Relate CLI ({lib.relate_version()}) read-only on data/work/bughunt/k9.rl, a complete directed graph of 9 nodes (72 E relationships)",
             f"statement: {QUERY}",
             f"the harness kills the process when its memory footprint (top) reaches {GUARD_GB} GB, so no case can take the machine down",
             ""]
    for label, timeout, extra in CASES:
        stmt = QUERY.replace("[:E*]", "[:E*1..6]") if "control" in label else QUERY
        res = lib.cli_run(STORE, stmt, timeout=timeout, extra=extra, guard_gb=GUARD_GB)
        outcome = res.get("error") or json.dumps(res.get("rows"))
        rate = (res["footprint_gb"] / (res["ms"] / 1000)) if res.get("footprint_gb") and res.get("ms") else 0
        lines.append(f"{label:58} -> {outcome[:160]}")
        lines.append(f"{'':58}    peak footprint {res.get('footprint_gb')} GB after {res['ms'] / 1000:.1f} s ({rate:.1f} GB/s), exit {res.get('exit')}")
    OUT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
