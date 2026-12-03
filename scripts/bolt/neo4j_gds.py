import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

import networkx as nx
import relate
from neo4j import GraphDatabase

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
import graph_algorithms

RELATE = shutil.which("relate") or str(Path.home() / ".local" / "bin" / "relate")
IMAGE = "neo4j:community"
CONTAINER = "linkmap-gds-neo4j"
HTTP_PORT = 7476
BOLT_PORT = 7689
PASSWORD = "linkmap-gds"
OUT = ROOT / "results" / "neo4j_gds.txt"
SCOPES = {"LoopScope": "every company inside an ownership loop of any length (SCC members)",
          "GroupScope": "the largest ownership group (largest weakly connected component)"}
lines = []


def note(text=""):
    lines.append(text)
    print(text, flush=True)


def run(command, check=True):
    completed = subprocess.run(command, capture_output=True, text=True)
    if check and completed.returncode != 0:
        raise RuntimeError(" ".join(command) + "\n" + completed.stdout + completed.stderr)
    return completed


def wait_for_neo4j():
    deadline = time.time() + 240
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"http://localhost:{HTTP_PORT}", timeout=2) as response:
                return json.loads(response.read())
        except OSError:
            time.sleep(2)
    raise RuntimeError("Neo4j did not start")


def scopes_from_store():
    conn, rows, listed, _ = graph_algorithms.load(ROOT / "linkmap.rl")
    graph, kinds, placeholders = graph_algorithms.build(rows)
    conn.close()
    loops = [c for c in nx.strongly_connected_components(graph) if len(c) > 1]
    largest = max(nx.weakly_connected_components(graph), key=len)
    return graph, kinds, {"LoopScope": set().union(*loops), "GroupScope": set(largest)}, loops


def label_copy(copy, members, kinds):
    conn = relate.connect(str(copy))
    for label, ids in members.items():
        companies = sorted(n for n in ids if kinds.get(n) == "Company")
        persons = sorted(n for n in ids if kinds.get(n) == "Person")
        conn.execute(f"UNWIND $ids AS n MATCH (c:Company {{number: n}}) SET c:{label}", {"ids": companies})
        conn.execute(f"UNWIND $ids AS k MATCH (p:Person {{key: k}}) SET p:{label}", {"ids": persons})
    conn.execute("MATCH (n) WHERE n.name_vec IS NOT NULL REMOVE n.name_vec")
    conn.close()


def nx_pagerank_top(graph, members, k):
    sub = graph.subgraph(members).reverse(copy=True)
    scores = nx.pagerank(sub, alpha=0.85, weight="weight")
    return [n for n, _ in sorted(scores.items(), key=lambda item: (-item[1], str(item[0])))[:k]]


def main():
    work = Path(tempfile.mkdtemp(prefix="linkmap-gds-"))
    copy = work / "scoped.rl"
    env_file = work / "neo4j.env"
    shutil.copyfile(ROOT / "linkmap.rl", copy)
    graph, kinds, members, loops = scopes_from_store()
    label_copy(copy, members, kinds)
    env_file.write_text(f"NEO4J_URI=http://localhost:{HTTP_PORT}\nNEO4J_USERNAME=neo4j\nNEO4J_PASSWORD={PASSWORD}\nNEO4J_DATABASE=neo4j\n")
    os.chmod(env_file, 0o600)
    run(["docker", "rm", "-f", CONTAINER], check=False)
    run(["docker", "run", "-d", "--name", CONTAINER, "-p", f"127.0.0.1:{HTTP_PORT}:7474", "-p", f"127.0.0.1:{BOLT_PORT}:7687",
         "-e", f"NEO4J_AUTH=neo4j/{PASSWORD}", "-e", 'NEO4J_PLUGINS=["graph-data-science"]',
         "-e", "NEO4J_dbms_security_procedures_unrestricted=gds.*", IMAGE])
    driver = None
    try:
        info = wait_for_neo4j()
        driver = GraphDatabase.driver(f"bolt://localhost:{BOLT_PORT}", auth=("neo4j", PASSWORD))
        deadline = time.time() + 120
        while True:
            try:
                gds_version = driver.execute_query("RETURN gds.version() AS v").records[0]["v"]
                break
            except Exception:
                if time.time() > deadline:
                    raise
                time.sleep(3)
        note("Neo4j Graph Data Science over LinkMap ownership, pushed from linkmap.rl with relate push")
        note(f"Neo4j {info['neo4j_version']} {info['neo4j_edition']} in Docker ({IMAGE}), GDS {gds_version} (free community plugin), loopback only")
        note(run([RELATE, "--version"]).stdout.splitlines()[0])
        note(f"store: linkmap.rl sha256 {graph_algorithms.sha256(ROOT / 'linkmap.rl')}")
        note("source: a temporary copy of linkmap.rl; scope labels added and name_vec removed on the copy only; linkmap.rl is untouched")
        note("reference: scripts/graph_algorithms.py (networkx over the same store, read through relate-db)")
        for label in ("Company", "Person"):
            driver.execute_query(f"CREATE CONSTRAINT {label.lower()}_id IF NOT EXISTS FOR (n:{label}) REQUIRE n.id IS UNIQUE")
        note("merge keys indexed in Neo4j first: unique constraints on Company.id and Person.id")
        note()
        for label, description in SCOPES.items():
            scope = work / f"{label}.cypher"
            scope.write_text(f"MATCH p = (:{label})-[:OWNS]->(:{label}) RETURN p")
            started = time.time()
            push = run([RELATE, "push", "--to", str(env_file), "--database", str(copy), "--query", str(scope),
                        "--merge-key", "Company:id", "--merge-key", "Person:id", "--batch-size", "5000"])
            note(f"scope {label}: {description}")
            note(f"  members in the store: {len(members[label])}")
            note(f"  relate push ({time.time() - started:.1f} s): {push.stdout.strip().splitlines()[-1]}")
        note()

        records = driver.execute_query("MATCH (n:LoopScope) RETURN count(n) AS n").records
        note(f"LoopScope nodes in Neo4j: {records[0]['n']}")
        driver.execute_query("""
            MATCH (s:LoopScope)-[r:OWNS]->(t:LoopScope)
            WITH s, t, max(coalesce(r.shares_lo, 0)) / 100.0 AS w
            RETURN gds.graph.project('loops', s, t, {relationshipProperties: {w: w}}) AS g""")
        scc = driver.execute_query("""
            CALL gds.scc.stream('loops') YIELD nodeId, componentId
            RETURN componentId, collect(coalesce(gds.util.asNode(nodeId).number, gds.util.asNode(nodeId).key)) AS members""").records
        gds_components = {frozenset(r["members"]) for r in scc if len(r["members"]) > 1}
        nx_components = {frozenset(c) for c in loops}
        note("gds.scc.stream on LoopScope against networkx strongly_connected_components on the whole store")
        note(f"  GDS components with 2 or more nodes: {len(gds_components)}; networkx: {len(nx_components)}")
        note(f"  identical component sets: {gds_components == nx_components}")
        note()

        records = driver.execute_query("MATCH (n:GroupScope) RETURN count(n) AS n").records
        note(f"GroupScope nodes in Neo4j: {records[0]['n']}")
        driver.execute_query("""
            MATCH (s:GroupScope)-[r:OWNS]->(t:GroupScope)
            WITH s, t, max(coalesce(r.shares_lo, 0)) / 100.0 AS w
            RETURN gds.graph.project('group', t, s, {relationshipProperties: {w: w}}) AS g""")
        wcc = driver.execute_query("CALL gds.wcc.stats('group') YIELD componentCount RETURN componentCount").records[0]
        note(f"gds.wcc.stats on GroupScope: {wcc['componentCount']} component (networkx: 1 by construction)")
        top = driver.execute_query("""
            CALL gds.pageRank.stream('group', {relationshipWeightProperty: 'w', dampingFactor: 0.85, maxIterations: 100, tolerance: 1e-9})
            YIELD nodeId, score
            WITH gds.util.asNode(nodeId) AS n, score ORDER BY score DESC LIMIT 20
            RETURN coalesce(n.number, n.key) AS id, n.name AS name, score""").records
        gds_top = [r["id"] for r in top]
        nx_top = nx_pagerank_top(graph, members["GroupScope"], 20)
        note("gds.pageRank.stream on GroupScope (edges reversed: owned company -> owner, weight = lower stake bound) against networkx.pagerank on the same subgraph")
        note(f"  top 10 shared: {len(set(gds_top[:10]) & set(nx_top[:10]))} of 10; top 20 shared: {len(set(gds_top) & set(nx_top))} of 20")
        note("  scores differ by design: networkx spreads dangling-node mass across all nodes, GDS does not")
        for rank, r in enumerate(top[:10], 1):
            note(f"  {rank:2d}. {r['id']:40.40s} {str(r['name'] or '')[:44]:44s} {r['score']:.4f}  networkx rank {nx_top.index(r['id']) + 1 if r['id'] in nx_top else '>20'}")
        louvain = driver.execute_query("""
            CALL gds.louvain.stats('group', {relationshipWeightProperty: 'w'})
            YIELD communityCount, modularity RETURN communityCount, modularity""").records[0]
        note(f"gds.louvain.stats on GroupScope: {louvain['communityCount']} communities, modularity {louvain['modularity']:.4f}")
        note("  (networkx Louvain on the same group in results/graph_algorithms.txt; both are heuristics, so counts are close, not equal)")
    finally:
        if driver is not None:
            driver.close()
        run(["docker", "rm", "-f", CONTAINER], check=False)
        shutil.rmtree(work, ignore_errors=True)
        OUT.write_text("\n".join(lines) + "\n")


if __name__ == "__main__":
    if os.environ.get("PYTHONHASHSEED") != "0":
        os.execve(sys.executable, [sys.executable] + sys.argv, {**os.environ, "PYTHONHASHSEED": "0"})
    main()
