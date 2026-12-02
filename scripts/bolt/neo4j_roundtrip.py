import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RELATE = shutil.which("relate") or str(Path.home() / ".local" / "bin" / "relate")
NUMBER = "02873779"
IMAGE = "neo4j:community"
CONTAINER = "linkmap-roundtrip-neo4j"
HTTP_PORT = 7475
BOLT_PORT = 7688
PASSWORD = "linkmap-roundtrip"
CLOSURE = ROOT / "scripts" / "bolt" / "closure_02873779.cypher"
MERGE_KEYS = ["Company:id", "Person:id", "Sanctioned:id", "UKDesignated:id", "Flag:id"]
PULL_QUERY = "MATCH p = ()-[]->() RETURN p; MATCH (n) RETURN n"
VOLATILE = {"cypher", "cypher_screening", "elapsed_ms_screening", "elapsed_ms_by_query", "elapsed_ms_total",
            "elapsed_ms_without_witness", "witness_total_edges", "witness_total_edges_count_ms"}
lines = []


def note(text=""):
    lines.append(text)
    print(text)


def run(command, check=True):
    completed = subprocess.run(command, capture_output=True, text=True)
    if check and completed.returncode != 0:
        raise RuntimeError(" ".join(command) + "\n" + completed.stdout + completed.stderr)
    return completed


def rows(database, statement):
    out = run([RELATE, "--database", str(database), "--read-only", "--mode", "envelope", "-c", statement]).stdout
    return json.loads(out.splitlines()[0])["rows"]


def closure_counts(database, scoped):
    if not scoped:
        nodes = rows(database, "MATCH (n) RETURN labels(n)[0] AS label, count(*) AS n ORDER BY label")
        rels = rows(database, "MATCH ()-[r]->() RETURN type(r) AS type, count(*) AS n ORDER BY type")
        return {row["label"]: row["n"] for row in nodes}, {row["type"]: row["n"] for row in rels}
    owners = "MATCH (:Company {number: '02873779'})<-[:OWNS|CONTROLS|OWNED*0..6]-(o) WITH DISTINCT o "
    nodes = rows(database, owners + "OPTIONAL MATCH (o)-[:LISTED_AS|UK_LISTED_AS|HAS_FLAG]->(x) WITH collect(DISTINCT o) + collect(DISTINCT x) AS found UNWIND found AS n WITH DISTINCT n RETURN labels(n)[0] AS label, count(*) AS n ORDER BY label")
    chain_rels = rows(database, "MATCH p = (:Company {number: '02873779'})<-[:OWNS|CONTROLS|OWNED*1..6]-() UNWIND relationships(p) AS r WITH DISTINCT r RETURN type(r) AS type, count(*) AS n ORDER BY type")
    listing_rels = rows(database, owners + "MATCH (o)-[r:LISTED_AS|UK_LISTED_AS|HAS_FLAG]->() RETURN type(r) AS type, count(*) AS n ORDER BY type")
    return {row["label"]: row["n"] for row in nodes}, {row["type"]: row["n"] for row in chain_rels + listing_rels}


def stable_memo(database):
    memo = json.loads(run([sys.executable, str(ROOT / "scripts" / "memo.py"), NUMBER, "--database", str(database), "--format", "json"]).stdout)
    for key in VOLATILE:
        memo.pop(key, None)
    for owner in memo["owners"]:
        owner.pop("witness", None)
        owner.pop("witness_n", None)
        for chain in owner["chains"]:
            chain.pop("relationship_ids", None)
    return memo


def wait_for_neo4j():
    deadline = time.time() + 120
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"http://localhost:{HTTP_PORT}", timeout=2) as response:
                return json.loads(response.read())
        except OSError:
            time.sleep(2)
    raise RuntimeError("Neo4j did not start")


def main():
    work = Path(tempfile.mkdtemp(prefix="linkmap-roundtrip-"))
    source = work / "source.rl"
    back = work / "back.rl"
    env_file = work / "neo4j.env"
    shutil.copyfile(ROOT / "linkmap.rl", source)
    vectors = rows(source, "MATCH (n) WHERE n.name_vec IS NOT NULL RETURN count(n) AS n")[0]["n"]
    run([RELATE, "--database", str(source), "-c", "MATCH (n) WHERE n.name_vec IS NOT NULL REMOVE n.name_vec"])
    env_file.write_text(f"NEO4J_URI=http://localhost:{HTTP_PORT}\nNEO4J_USERNAME=neo4j\nNEO4J_PASSWORD={PASSWORD}\nNEO4J_DATABASE=neo4j\n")
    os.chmod(env_file, 0o600)
    run(["docker", "rm", "-f", CONTAINER], check=False)
    run(["docker", "run", "-d", "--name", CONTAINER, "-p", f"{HTTP_PORT}:7474", "-p", f"{BOLT_PORT}:7687",
         "-e", f"NEO4J_AUTH=neo4j/{PASSWORD}", IMAGE])
    try:
        info = wait_for_neo4j()
        time.sleep(5)
        note(f"Neo4j {info['neo4j_version']} {info['neo4j_edition']} in Docker ({IMAGE}), Query API on localhost:{HTTP_PORT}")
        note(run([RELATE, "--version"]).stdout.splitlines()[0])
        note(f"Case: {NUMBER} (ROBINBEST LIMITED), scope: {CLOSURE.relative_to(ROOT)}")
        note(f"Source: a temporary copy of linkmap.rl with name_vec removed from {vectors} Person nodes. Neo4j Community stores no VECTOR properties (aligned and standard formats; block is Enterprise). No memo statement reads name_vec.")
        note()
        key_flags = [flag for key in MERGE_KEYS for flag in ("--merge-key", key)]
        started = time.time()
        push = run([RELATE, "push", "--to", str(env_file), "--database", str(source), "--query", str(CLOSURE), *key_flags])
        note(f"relate push ({time.time() - started:.1f} s):")
        for line in push.stdout.strip().splitlines():
            note("  " + line)
        second = run([RELATE, "push", "--to", str(env_file), "--database", str(source), "--query", str(CLOSURE), *key_flags])
        note("second push of the same scope (0 created: every row merges on its key):")
        for line in second.stdout.strip().splitlines():
            note("  " + line)
        note()
        started = time.time()
        pull = run([RELATE, "pull", "--from", str(env_file), "--query", PULL_QUERY, "--database", str(back)])
        note(f"relate pull ({time.time() - started:.1f} s): {(pull.stdout.strip() or pull.stderr.strip()).split(' to /')[0]} into a new .rl")
        note()
        source_nodes, source_rels = closure_counts(source, scoped=True)
        back_nodes, back_rels = closure_counts(back, scoped=False)
        note("counts       source closure   pulled back")
        for label in sorted(set(source_nodes) | set(back_nodes)):
            note(f"  node {label:<14} {source_nodes.get(label, 0):>8} {back_nodes.get(label, 0):>12}")
        for rel_type in sorted(set(source_rels) | set(back_rels)):
            note(f"  rel  {rel_type:<14} {source_rels.get(rel_type, 0):>8} {back_rels.get(rel_type, 0):>12}")
        counts_match = source_nodes == back_nodes and source_rels == back_rels
        note(f"counts match: {counts_match}")
        note()
        source_memo = stable_memo(source)
        back_memo = stable_memo(back)
        memo_match = source_memo == back_memo
        note("memo (scripts/memo.py --format json, timings, statement text, element ids and whole-store edge totals removed):")
        note(f"  source verdicts: OFAC {source_memo['sanctions']['ofac']['verdict']}, owners {[(o['owner_name'], o['effective_lo_pct'], o['effective_hi_pct'], o['verdict_25']) for o in source_memo['owners']]}")
        note(f"  pulled verdicts: OFAC {back_memo['sanctions']['ofac']['verdict']}, owners {[(o['owner_name'], o['effective_lo_pct'], o['effective_hi_pct'], o['verdict_25']) for o in back_memo['owners']]}")
        note(f"memo identical: {memo_match}")
        if not memo_match:
            for key in sorted(set(source_memo) | set(back_memo)):
                if source_memo.get(key) != back_memo.get(key):
                    note(f"  differs: {key}")
    finally:
        run(["docker", "rm", "-f", CONTAINER], check=False)
        shutil.rmtree(work, ignore_errors=True)
    (ROOT / "results" / "neo4j_roundtrip.txt").write_text("\n".join(lines) + "\n")


if __name__ == "__main__":
    main()
