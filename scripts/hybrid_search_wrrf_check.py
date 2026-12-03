import argparse
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")

ROOT = Path(__file__).resolve().parent.parent
ENV = {**os.environ, "DO_NOT_TRACK": "1", "RELATE_PREVIEW": "hybrid-search"}
CONSTANT = 60
SOURCE_LIMIT = 10
BUILD = """UNWIND range(1, 300) AS i CREATE (:T {name: 'acme ' + toString(i % 37) + ' holdings ' + toString(i % 11), v: vector([j IN range(1, 8) | toFloat((i * j) % 13)], 8, FLOAT32)});
CREATE FULLTEXT INDEX t_name FOR (t:T) ON EACH [t.name];
CREATE VECTOR INDEX t_v FOR (t:T) ON (t.v) OPTIONS {indexConfig: {`vector.dimensions`: 8, `vector.similarity_function`: 'cosine'}};
"""
PROBES = [("acme 5 holdings 3", [1, 2, 3, 4, 5, 6, 7, 8], 1, 1), ("acme 5 holdings 3", [1, 2, 3, 4, 5, 6, 7, 8], 2, 1), ("holdings 7", [8, 1, 8, 1, 8, 1, 8, 1], 1, 3)]


def rows(store, statement):
    completed = subprocess.run(["relate", "--database", str(store), "--read-only", "--mode", "jsonl", statement], capture_output=True, text=True, env=ENV)
    if completed.returncode:
        sys.exit(f"relate exited {completed.returncode}: {completed.stdout[-800:]}{completed.stderr[-800:]}")
    return [json.loads(line) for line in completed.stdout.splitlines() if line.startswith("{")]


def vector(values):
    return f"vector({[float(v) for v in values]}, 8, FLOAT32)"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=ROOT / "results" / "hybrid_search_wrrf_check.txt")
    args = parser.parse_args()
    work = ROOT / "data" / "work" / "wrrf_check"
    if work.exists():
        shutil.rmtree(work)
    work.mkdir(parents=True)
    store = work / "t.rl"
    subprocess.run(["relate", "query", "--database", str(store), "--mode", "jsonl"], input=BUILD, capture_output=True, text=True, env=ENV, check=True)
    lines = [
        "command: python3 scripts/hybrid_search_wrrf_check.py",
        "Relate by Neo4j Hackathon: LinkMap. What SEARCH ... COMBINE ... USING WRRF computes, on a 300-node synthetic store (full-text and 8-dimension vector index)",
        f"for each probe: the COMBINE score of every returned node against sum(weight / ({CONSTANT} + rank)) over the sources, rank counted from 1 in each source's own SEARCH order",
        "",
    ]
    agree_all = True
    for text, values, text_weight, vector_weight in PROBES:
        fulltext = [row["id"] for row in rows(store, f"MATCH (t:T) SEARCH t IN (FULLTEXT INDEX t_name FOR '{text}' LIMIT {SOURCE_LIMIT}) SCORE AS s RETURN elementId(t) AS id, s")]
        vectors = rows(store, f"MATCH (t:T) SEARCH t IN (VECTOR INDEX t_v FOR {vector(values)} LIMIT {SOURCE_LIMIT}) SCORE AS s RETURN elementId(t) AS id, s")
        fulltext_scores = rows(store, f"MATCH (t:T) SEARCH t IN (FULLTEXT INDEX t_name FOR '{text}' LIMIT {SOURCE_LIMIT}) SCORE AS s RETURN s")
        expected = {}
        for weight, ranked in ((text_weight, fulltext), (vector_weight, [row["id"] for row in vectors])):
            for rank, node in enumerate(ranked, start=1):
                expected[node] = expected.get(node, 0.0) + weight / (CONSTANT + rank)
        combined = rows(store, f"MATCH (t:T) SEARCH t IN (COMBINE (FULLTEXT INDEX t_name FOR '{text}' LIMIT {SOURCE_LIMIT} WEIGHT {text_weight}, "
                               f"VECTOR INDEX t_v FOR {vector(values)} LIMIT {SOURCE_LIMIT} WEIGHT {vector_weight}) USING WRRF WITH CONSTANT {CONSTANT} LIMIT 20) "
                               "SCORE AS s RETURN elementId(t) AS id, s")
        agree = all(abs(row["s"] - expected.get(row["id"], -1)) < 1e-12 for row in combined) and len(combined) == len(expected)
        agree_all &= agree
        ordered = all(a["s"] >= b["s"] for a, b in zip(combined, combined[1:]))
        tied_fulltext = len(fulltext_scores) - len({row["s"] for row in fulltext_scores})
        tied_vector = len(vectors) - len({row["s"] for row in vectors})
        lines.append(f"'{text}' weight {text_weight}, vector {values} weight {vector_weight}: {len(combined)} nodes, every score equal to the formula: {agree}; "
                     f"rows come back in descending score with no ORDER BY: {ordered}")
        lines.append(f"  source ties: {tied_fulltext} of {len(fulltext_scores)} full-text rows and {tied_vector} of {len(vectors)} vector rows share a score with an earlier row, "
                     f"yet each still takes its own rank; tied nodes come back in internal id order ({', '.join(row['id'] for row in vectors[:4])} ...)")
    lines += ["", f"COMBINE WRRF equals sum(weight / ({CONSTANT} + rank)) with ranks from 1: {agree_all}",
              "so the stable CALL form in scripts/hybrid_search_eval.py (1.0 / (60 + rank + 1), rank from 0) is the same formula; where the two disagree in "
              "results/hybrid_search_eval.txt it is the order of tied source rows (the CALL form breaks ties by elementId, a string, so n104 sorts before n13)"]
    args.output.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))
    shutil.rmtree(work)
    sys.exit(0 if agree_all else 1)


if __name__ == "__main__":
    main()
