import json
import os
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "scripts" / "bolt"))
import diff_lib

OUT = ROOT / "results" / "aura_prep.txt"
ENV = ROOT / "data" / "work" / "aura" / "local.env"
FULL = ROOT / "linkmap.rl"
SCENARIOS = [
    ("fixture", ROOT / "data" / "work" / "fixture" / "main.rl", ["x"]),
    ("linkmap-lv", ROOT / "linkmap-lv.rl", ["40003134620", "40203499463"]),
]
COUNT = ("MATCH (n) WITH count(n) AS nodes, sum(size(keys(n))) AS nprops "
         "OPTIONAL MATCH ()-[r]->() RETURN nodes, nprops, count(r) AS rels, sum(size(keys(r))) AS rprops")



def without_home(text):
    root = str(Path(__file__).resolve().parents[2])
    return text.replace(root + "/", "").replace(str(Path.home()), "~")

def docker(*args):
    return subprocess.run(["docker", *args], capture_output=True, text=True).stdout.strip()


def counts(store):
    done = subprocess.run(["/usr/bin/time", "-l", diff_lib.RELATE, "--database", str(store), "--read-only", "--mode", "jsonl",
                           "--expression-memory-limit", "none", "-c", COUNT], capture_output=True, text=True)
    row = json.loads([line for line in done.stdout.splitlines() if line.startswith("{")][-1])
    rss = next((int(line.split()[0]) for line in done.stderr.splitlines() if "maximum resident set size" in line), 0)
    return row, rss


def disk_kb():
    sizes = docker("exec", diff_lib.CONTAINER, "du", "-sk", "/data/databases/neo4j", "/data/transactions/neo4j")
    return {Path(p).parts[2]: int(k) for k, p in (line.split() for line in sizes.splitlines())}


def machine_state():
    swap = subprocess.run(["sysctl", "-n", "vm.swapusage"], capture_output=True, text=True).stdout.strip()
    procs = subprocess.run(["ps", "-axo", "rss,command"], capture_output=True, text=True).stdout.splitlines()
    others = [p.strip() for p in procs if "relate" in p and ("serve" in p or "--database" in p) and "aura_prep" not in p]
    return swap, others


def main():
    lines = ["command: /tmp/lmvenv/bin/python scripts/bolt/aura_prep_local.py",
             "what: scripts/bolt/aura_push.py and scripts/bolt/aura_check.py run end to end against a local Neo4j Community in Docker; nothing touches Aura",
             ""]
    swap, others = machine_state()
    lines.append(f"machine at start: swap {swap}")
    for p in others:
        rss, _, cmd = p.partition(" ")
        lines.append(f"  another agent's Relate process: {int(rss) / 1e6:.1f} GB resident: {cmd[:160]}")
    full, full_rss = counts(FULL)
    lines.append(f"linkmap.rl: {FULL.stat().st_size:,} bytes on disk; {full['nodes']:,} nodes ({full['nprops']:,} properties), {full['rels']:,} relationships ({full['rprops']:,} properties); a read-only Relate load of it peaked at {full_rss / 1e9:.2f} GB resident")
    lines.append("the whole store was not pushed here: the push holds the store in Relate (the peak above) beside Neo4j's 2 GB heap and 1 GB page cache, on a Mac whose swap is the line above with another agent's store loaded; it runs on the EC2 machine instead with the same command")
    lines.append("measured instead: the two stores below, the second a real 365k-node LinkMap store of the same schema family, and the full store's size modelled from it")
    lines.append("")
    measured = {}
    ENV.parent.mkdir(parents=True, exist_ok=True)
    ENV.write_text(f"NEO4J_URI=http://localhost:{diff_lib.HTTP_PORT}\nNEO4J_USERNAME=neo4j\nNEO4J_PASSWORD={diff_lib.PASSWORD}\nNEO4J_DATABASE=neo4j\n")
    os.chmod(ENV, 0o600)
    try:
        for name, store, numbers in SCENARIOS:
            src, src_rss = counts(store)
            driver, info = diff_lib.start_neo4j(fresh=True)
            driver.close()
            lines.append(f"=== {name}: {store.relative_to(ROOT)}, {store.stat().st_size:,} bytes, {src['nodes']:,} nodes ({src['nprops']:,} properties), {src['rels']:,} relationships ({src['rprops']:,} properties), Relate load peak {src_rss / 1e6:.0f} MB")
            lines.append(f"Neo4j {info['neo4j_version']} {info['neo4j_edition']} in Docker ({diff_lib.IMAGE}), heap 1 to 2 GB, page cache 1 GB, loopback only, fresh container")
            docker("exec", diff_lib.CONTAINER, "sync")
            empty = disk_kb()
            lines.append(f"empty database on disk: store files {empty.get('databases', 0) / 1024:.1f} MB, transaction logs {empty.get('transactions', 0) / 1024:.1f} MB")
            started = time.time()
            push = subprocess.run([sys.executable, str(ROOT / "scripts" / "bolt" / "aura_push.py"), "--env", str(ENV), "--source", str(store), "--drop-vectors"], capture_output=True, text=True)
            push_s = time.time() - started
            lines.append(f"--- scripts/bolt/aura_push.py --env data/work/aura/local.env --source {store.relative_to(ROOT)} --drop-vectors (exit {push.returncode}, {push_s:.0f} s in all) ---")
            lines += push.stdout.strip().splitlines()
            if push.returncode != 0:
                lines += push.stderr.strip().splitlines()[-20:]
            docker("exec", diff_lib.CONTAINER, "sync")
            after = disk_kb()
            stats = docker("stats", "--no-stream", "--format", "{{.MemUsage}}", diff_lib.CONTAINER)
            store_mb = (after.get("databases", 0) - empty.get("databases", 0)) / 1024
            tx_mb = (after.get("transactions", 0) - empty.get("transactions", 0)) / 1024
            lines.append(f"measured after both pushes: store files grew {store_mb:.1f} MB (now {after.get('databases', 0) / 1024:.1f} MB), transaction logs grew {tx_mb:.1f} MB (now {after.get('transactions', 0) / 1024:.1f} MB), container memory {stats}")
            measured[name] = {"src": src, "store_mb": after.get("databases", 0) / 1024, "tx_mb": after.get("transactions", 0) / 1024, "push_s": push_s}
            started = time.time()
            check = subprocess.run([sys.executable, str(ROOT / "scripts" / "bolt" / "aura_check.py"), "--env", str(ENV), "--database", str(store), "--numbers", *numbers], capture_output=True, text=True)
            lines.append(f"--- scripts/bolt/aura_check.py --env data/work/aura/local.env --database {store.relative_to(ROOT)} --numbers {' '.join(numbers)} (exit {check.returncode}, {time.time() - started:.0f} s) ---")
            lines += check.stdout.strip().splitlines()
            if check.returncode != 0:
                lines += check.stderr.strip().splitlines()[-20:]
            lines.append("")
            diff_lib.stop_neo4j()
    finally:
        diff_lib.stop_neo4j()
        ENV.unlink(missing_ok=True)
    lv = measured.get("linkmap-lv")
    if lv:
        src = lv["src"]
        by_elements = lv["store_mb"] * (full["nodes"] + full["rels"]) / (src["nodes"] + src["rels"])
        by_props = lv["store_mb"] * (full["nodes"] + full["rels"] + full["nprops"] + full["rprops"]) / (src["nodes"] + src["rels"] + src["nprops"] + src["rprops"])
        low, high = sorted([by_elements, by_props])
        lines.append("MODELED, NOT SOURCED: the full store's Neo4j size scaled from linkmap-lv's measured store files")
        lines.append(f"  by nodes plus relationships: {by_elements:.0f} MB; by nodes, relationships and properties: {by_props:.0f} MB; range {low:.0f} to {high:.0f} MB (vectors excluded, as Community stores none)")
        lines.append(f"  push time scaled the same way: about {lv['push_s'] * (full['nodes'] + full['rels']) / (src['nodes'] + src['rels']) / 60:.0f} minutes for dry run, push and second push together over loopback")
        lines.append("  for sizing: the Aura instance must hold the store files plus the indexes Aura builds for the 8 uniqueness constraints; Person.name_vec and ListedName.vec add 128 bytes of INTEGER8 per vector before overhead if pushed without --drop-vectors")
    OUT.write_text(without_home("\n".join(lines) + "\n"))
    print("\n".join(lines))


if __name__ == "__main__":
    main()
