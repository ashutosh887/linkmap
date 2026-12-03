import argparse
import csv
import json
import os
import re
import shutil
import subprocess
import sys
import time
from multiprocessing import Pool
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")

sys.path.insert(0, str(Path(__file__).resolve().parent))
from person_matching import DIMENSIONS, trigram_vector

ROOT = Path(__file__).resolve().parent.parent
RELATE = os.environ.get("RELATE", "relate")
SUFFIX_WORDS = {"LIMITED", "LTD", "LLP", "PLC"}
CHUNK_ROWS = 15000
VECTOR_INDEX = "company_name_vec"
VECTOR_PROPERTY = "name_vec"
INDEX_STATEMENT = (f"CREATE VECTOR INDEX {VECTOR_INDEX} IF NOT EXISTS FOR (c:Company) ON (c.{VECTOR_PROPERTY}) "
                   f"OPTIONS {{indexConfig: {{`vector.dimensions`: {DIMENSIONS}, `vector.similarity_function`: 'cosine'}}}}")
WORD = re.compile(r"[A-Z0-9]+")


def search_key(name):
    words = WORD.findall((name or "").upper())
    kept = [word for word in words if word not in SUFFIX_WORDS] or words
    return " ".join(kept)


def vector_text(row):
    number, name = row
    vector = trigram_vector(search_key(name))
    return (number, " ".join(map(str, vector))) if vector else None


def relate(database, *arguments, script=None, read_only=False, load_dir=None):
    command = [RELATE, "query", "--database", str(database), "--mode", "jsonl", "--max-rows", "0", "--timeout", "0"]
    if read_only:
        command.append("--read-only")
    if load_dir:
        command += ["--load-csv-dir", str(load_dir)]
    completed = subprocess.run(command + list(arguments), input=script, capture_output=True, text=True)
    if completed.returncode:
        sys.exit(f"relate exited {completed.returncode}:\n{completed.stdout[-2000:]}{completed.stderr[-2000:]}")
    return [json.loads(line) for line in completed.stdout.splitlines() if line.startswith("{")]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--database", type=Path, required=True, help="writable store that gets the vectors and the index")
    parser.add_argument("--copy-from", type=Path, help="copy this store to --database first (refuses an existing --database)")
    parser.add_argument("--stage", type=Path, default=ROOT / "data" / "work" / "hybrid_vectors")
    parser.add_argument("--output", type=Path, default=ROOT / "results" / "hybrid_search_build.txt")
    args = parser.parse_args()
    timings = {}
    started = time.monotonic()
    if args.copy_from:
        if args.database.exists():
            sys.exit(f"{args.database} exists; remove it or drop --copy-from")
        args.database.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(args.copy_from, args.database)
    source_bytes = args.database.stat().st_size
    step = time.monotonic()
    rows = [(row["number"], row["name"]) for row in relate(args.database, "-c", "MATCH (c:Company) RETURN c.number AS number, c.name AS name", read_only=True)]
    timings["read names"] = time.monotonic() - step
    step = time.monotonic()
    with Pool() as pool:
        vectors = [item for item in pool.map(vector_text, rows, chunksize=5000) if item]
    timings["trigram vectors in python"] = time.monotonic() - step
    if args.stage.exists():
        shutil.rmtree(args.stage)
    args.stage.mkdir(parents=True)
    files = []
    for start in range(0, len(vectors), CHUNK_ROWS):
        path = args.stage / f"vectors_{start // CHUNK_ROWS:03d}.csv"
        with open(path, "w", newline="") as handle:
            writer = csv.writer(handle)
            writer.writerow(["number", "vec"])
            writer.writerows(vectors[start:start + CHUNK_ROWS])
        files.append(path)
    statements = [f"LOAD CSV WITH HEADERS FROM 'file:///{path.name}' AS r MATCH (c:Company {{number: r.number}}) "
                  f"SET c.{VECTOR_PROPERTY} = vector([x IN split(r.vec, ' ') | toInteger(x)], {DIMENSIONS}, INT8)" for path in files]
    step = time.monotonic()
    relate(args.database, script=";\n".join(statements) + ";\n", load_dir=args.stage)
    timings["load vectors with LOAD CSV"] = time.monotonic() - step
    step = time.monotonic()
    relate(args.database, "-c", INDEX_STATEMENT)
    timings["create vector index"] = time.monotonic() - step
    check = relate(args.database, "-c", f"MATCH (c:Company) WHERE c.{VECTOR_PROPERTY} IS NOT NULL RETURN count(c) AS n", read_only=True)[0]["n"]
    shutil.rmtree(args.stage)
    lines = [
        f"command: python3 scripts/hybrid_search_build.py --database {args.database}"
        + (f" --copy-from {args.copy_from}" if args.copy_from else ""),
        f"store: {args.database.name}, {len(rows):,} Company nodes read, {len(vectors):,} vectors written, {check:,} Company nodes now hold {VECTOR_PROPERTY}",
        f"vector: character trigrams of the name with LIMITED, LTD, LLP and PLC dropped, hashed into {DIMENSIONS} INT8 dimensions (person_matching.trigram_vector)",
        f"index: {INDEX_STATEMENT}",
        f"store bytes before {source_bytes:,}, after {args.database.stat().st_size:,}",
    ]
    lines += [f"{name}: {seconds:.1f} s" for name, seconds in timings.items()]
    lines.append(f"total: {time.monotonic() - started:.1f} s")
    args.output.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
