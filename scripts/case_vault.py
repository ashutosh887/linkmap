import argparse
import os
import shutil
from pathlib import Path

import relate

ROOT = Path(__file__).resolve().parents[1]
NODES = """
MATCH (:Company {number: $number})<-[:OWNS|CONTROLS|OWNED*0..6]-(o)
WITH DISTINCT o
OPTIONAL MATCH (o)-[:LISTED_AS|UK_LISTED_AS|HAS_FLAG]->(x)
WITH collect(DISTINCT o) + collect(DISTINCT x) AS found
UNWIND found AS n
WITH DISTINCT n
RETURN elementId(n) AS key, labels(n)[0] AS label, properties(n) AS props
"""
RELS = """
MATCH (:Company {number: $number})<-[:OWNS|CONTROLS|OWNED*0..6]-(o)
WITH DISTINCT o
MATCH (a)-[r]->(b)
WHERE (b = o AND type(r) IN ['OWNS', 'CONTROLS', 'OWNED']) OR (a = o AND type(r) IN ['LISTED_AS', 'UK_LISTED_AS', 'HAS_FLAG'])
WITH DISTINCT r
RETURN elementId(startNode(r)) AS a, elementId(endNode(r)) AS b, type(r) AS type, properties(r) AS props
"""
LABELS = {"Company", "Person", "Sanctioned", "UKDesignated", "Flag", "EUDesignated", "UNDesignated", "LegalEntity"}
TYPES = {"OWNS", "CONTROLS", "OWNED", "LISTED_AS", "UK_LISTED_AS", "HAS_FLAG"}


def plain(props):
    return {k: v for k, v in props.items() if isinstance(v, (str, int, float, bool)) and not k.endswith("_vec")}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("number")
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    out = args.out or ROOT / "cases" / args.number
    source = relate.connect(str(ROOT / "linkmap.rl"), read_only=True)
    nodes = source.execute(NODES, {"number": args.number}).fetchall()
    keys = {row["key"] for row in nodes}
    rels = [row for row in source.execute(RELS, {"number": args.number}).fetchall() if row["a"] in keys and row["b"] in keys]
    source.close()

    shutil.rmtree(out, ignore_errors=True)
    out.parent.mkdir(parents=True, exist_ok=True)
    os.environ["RELATE_SNAPSHOT_FORMAT"] = "markdown"
    with relate.connect(str(out)) as vault:
        vault.autocommit = False
        for row in nodes:
            assert row["label"] in LABELS
            vault.execute(f"CREATE (n:{row['label']}) SET n = $props, n.case_key = $key", {"props": plain(row["props"]), "key": row["key"]})
        for row in rels:
            assert row["type"] in TYPES
            vault.execute(f"MATCH (a {{case_key: $a}}), (b {{case_key: $b}}) CREATE (a)-[r:{row['type']}]->(b) SET r = $props",
                          {"a": row["a"], "b": row["b"], "props": plain(row["props"])})
        vault.commit()

    check = relate.connect(str(out), read_only=True)
    back_nodes = check.execute("MATCH (n) RETURN count(n) AS n").single()["n"]
    back_rels = check.execute("MATCH ()-[r]->() RETURN count(r) AS n").single()["n"]
    ofac = check.execute((ROOT / "queries" / "ofac_50.cypher").read_text(), {"number": args.number}).single()
    check.close()
    notes = sorted(p.relative_to(out) for p in out.rglob("*.md"))
    lines = [
        f"case vault for {args.number}: {out.relative_to(ROOT)} (directory store, markdown codec: one note per node, relationships as wikilinks)",
        f"written: {len(nodes)} nodes, {len(rels)} relationships; reopened read-only: {back_nodes} nodes, {back_rels} relationships; equal: {(back_nodes, back_rels) == (len(nodes), len(rels))}",
        f"queries/ofac_50.cypher on the vault: confirmed {ofac['confirmed'] if ofac else None}, lo {ofac['lo_pct'] if ofac else None}%, hi {ofac['hi_pct'] if ofac else None}%",
        f"markdown notes: {len(notes)}",
    ] + [f"  {n}" for n in notes[:20]]
    print("\n".join(lines))
    return lines


if __name__ == "__main__":
    lines = main()
    (ROOT / "results" / "case_vault.txt").write_text("\n".join(lines) + "\n")
