import argparse
import csv
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")

sys.path.insert(0, str(Path(__file__).resolve().parent))
from hybrid_search_build import INDEX_STATEMENT, VECTOR_INDEX, VECTOR_PROPERTY, search_key
from person_matching import DIMENSIONS, trigram_vector

ROOT = Path(__file__).resolve().parent.parent
RELATE = os.environ.get("RELATE", "relate")
CSV_DIR = ROOT / "data" / "work" / "csv"
CHUNK_ROWS = 15000
PROBES = ["selvic shiping", "kentston properties", "shipping selvic"]


def relate_query(database, statement=None, script=None, load_dir=None, read_only=False):
    command = [RELATE, "query", "--database", str(database), "--mode", "jsonl", "--max-rows", "0", "--timeout", "0"]
    if read_only:
        command.append("--read-only")
    if load_dir:
        command += ["--load-csv-dir", str(load_dir)]
    if statement:
        command += ["-c", statement]
    completed = subprocess.run(command, input=script, capture_output=True, text=True)
    if completed.returncode:
        sys.exit(f"relate exited {completed.returncode}: {completed.stdout[-1500:]}{completed.stderr[-1500:]}")
    return [json.loads(line) for line in completed.stdout.splitlines() if line.startswith("{")]


def relate_import(database, nodes, relationships):
    command = [RELATE, "import", "--database", str(database), "--json"]
    for label, path in nodes:
        command += ["--nodes", f"{label}={path}"]
    for kind, path in relationships:
        command += ["--relationships", f"{kind}={path}"]
    started = time.monotonic()
    completed = subprocess.run(command, capture_output=True, text=True)
    seconds = time.monotonic() - started
    if completed.returncode:
        sys.exit(f"relate import exited {completed.returncode}: {completed.stdout[-1500:]}{completed.stderr[-1500:]}")
    return json.loads(completed.stdout), seconds


def slice_rows(limit):
    with open(CSV_DIR / "companies.csv", newline="") as handle:
        reader = csv.reader(handle)
        header = next(reader)
        companies = [row for _, row in zip(range(limit), reader)]
    ids = {row[0] for row in companies}
    with open(CSV_DIR / "owns_company.csv", newline="") as handle:
        reader = csv.reader(handle)
        owns_header = next(reader)
        owns = [row for row in reader if row[0] in ids and row[1] in ids]
    return header, companies, owns_header, owns


def write_csv(path, header, rows):
    with open(path, "w", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(header)
        writer.writerows(rows)
    return path


def vector_of(name):
    return trigram_vector(search_key(name)) if name else None


def summary(database):
    rows = relate_query(database, script=(
        f"MATCH (c:Company) RETURN count(c) AS companies, count(c.{VECTOR_PROPERTY}) AS with_vector;\n"
        "MATCH ()-[r:OWNS]->() RETURN count(r) AS owns;\n"
        f"MATCH (c:Company) WHERE c.{VECTOR_PROPERTY} IS NOT NULL RETURN c.number AS number, c.{VECTOR_PROPERTY} AS vec ORDER BY number LIMIT 3;\n"
    ), read_only=True)
    return rows


def probe(database):
    found = []
    for text in PROBES:
        vector = trigram_vector(search_key(text))
        rows = relate_query(database, f"MATCH (c:Company) SEARCH c IN (VECTOR INDEX {VECTOR_INDEX} FOR {vector} LIMIT 3) SCORE AS s "
                                      "RETURN c.number AS number ORDER BY s DESC, number", read_only=True)
        found.append([row["number"] for row in rows])
    return found


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--companies", type=int, default=100000)
    parser.add_argument("--work", type=Path, default=ROOT / "data" / "work" / "import_check")
    parser.add_argument("--output", type=Path, default=ROOT / "results" / "relate_import_check.txt")
    args = parser.parse_args()
    import pyarrow as pa
    import pyarrow.parquet as pq
    if args.work.exists():
        shutil.rmtree(args.work)
    args.work.mkdir(parents=True)
    header, companies, owns_header, owns = slice_rows(args.companies)
    name_at = header.index("name")
    vectors = [vector_of(row[name_at]) for row in companies]
    plain = write_csv(args.work / "companies.csv", header, companies)
    owns_path = write_csv(args.work / "owns.csv", owns_header, owns)
    with_vector = write_csv(args.work / "companies_vec.csv", header + [f"{VECTOR_PROPERTY}:vector{{coordinateType:byte,dimensions:{DIMENSIONS}}}"],
                            [row + [";".join(map(str, vector)) if vector else ""] for row, vector in zip(companies, vectors)])
    table = pa.table({
        "id": [row[0] for row in companies], "number": [row[1] for row in companies], "name": [row[2] for row in companies],
        "external": [row[3] == "true" for row in companies], "status": [row[4] for row in companies],
        VECTOR_PROPERTY: pa.array(vectors, type=pa.list_(pa.int8())),
    })
    parquet = args.work / "companies.parquet"
    pq.write_table(table, parquet)
    mapping = (f"Company={{id:ID(Entity)=id; number:string=number; name=name; external:boolean=external; status=status; "
               f"\"{VECTOR_PROPERTY}:vector{{coordinateType:byte,dimensions:{DIMENSIONS}}}\"={VECTOR_PROPERTY}}}")
    lines = [
        f"command: python3 scripts/relate_import_check.py --companies {args.companies}",
        "Relate by Neo4j Hackathon: LinkMap. relate import (1.5.0) on a slice of the build CSVs",
        f"slice: the first {len(companies):,} rows of data/work/csv/companies.csv (build_graph.py output) and the {len(owns):,} OWNS company-to-company rows inside it",
        f"{sum(1 for v in vectors if v):,} of the slice's companies have a name and get a {DIMENSIONS}-dimension INT8 trigram vector (scripts/hybrid_search_build.py)",
        "",
    ]
    results = {}

    store = args.work / "a_import_then_load_csv.rl"
    report, import_seconds = relate_import(store, [("Company", plain)], [("OWNS", owns_path)])
    stage = args.work / "stage"
    stage.mkdir()
    named = [(row[1], vector) for row, vector in zip(companies, vectors) if vector]
    files = [write_csv(stage / f"v{start // CHUNK_ROWS:03d}.csv", ["number", "vec"], [(number, " ".join(map(str, vector))) for number, vector in named[start:start + CHUNK_ROWS]])
             for start in range(0, len(named), CHUNK_ROWS)]
    started = time.monotonic()
    relate_query(store, script="".join(f"LOAD CSV WITH HEADERS FROM 'file:///{path.name}' AS r MATCH (c:Company {{number: r.number}}) "
                                       f"SET c.{VECTOR_PROPERTY} = vector([x IN split(r.vec, ' ') | toInteger(x)], {DIMENSIONS}, INT8);\n" for path in files),
                 load_dir=stage)
    load_seconds = time.monotonic() - started
    started = time.monotonic()
    relate_query(store, INDEX_STATEMENT)
    index_seconds = time.monotonic() - started
    results["a"] = (store, import_seconds + load_seconds + index_seconds)
    lines.append(f"A. today's path: relate import (CSV), then LOAD CSV in {len(files)} files of {CHUNK_ROWS:,} rows (the 8 MiB LOAD CSV cap), then CREATE VECTOR INDEX")
    lines.append(f"   import {import_seconds:.1f} s, LOAD CSV vectors {load_seconds:.1f} s, index {index_seconds:.1f} s, total {results['a'][1]:.1f} s, store {store.stat().st_size:,} bytes")

    store = args.work / "b_import_with_vector_column.rl"
    report, import_seconds = relate_import(store, [("Company", with_vector)], [("OWNS", owns_path)])
    started = time.monotonic()
    relate_query(store, INDEX_STATEMENT)
    index_seconds = time.monotonic() - started
    results["b"] = (store, import_seconds + index_seconds)
    lines.append(f"B. relate import (CSV) with the vector as a typed column {VECTOR_PROPERTY}:vector{{coordinateType:byte,dimensions:{DIMENSIONS}}}, then CREATE VECTOR INDEX")
    lines.append(f"   import {import_seconds:.1f} s, index {index_seconds:.1f} s, total {results['b'][1]:.1f} s, store {store.stat().st_size:,} bytes; report keys: {', '.join(sorted(report))}")

    store = args.work / "c_import_parquet.rl"
    report, import_seconds = relate_import(store, [(mapping.split("=", 1)[0], mapping.split("=", 1)[1] + "," + str(parquet))], [("OWNS", owns_path)])
    started = time.monotonic()
    relate_query(store, INDEX_STATEMENT)
    index_seconds = time.monotonic() - started
    results["c"] = (store, import_seconds + index_seconds)
    lines.append(f"C. relate import with companies from Parquet ({parquet.stat().st_size:,} bytes against {with_vector.stat().st_size:,} for the CSV), vector as a Parquet list<int8>, then CREATE VECTOR INDEX")
    lines.append(f"   import {import_seconds:.1f} s, index {index_seconds:.1f} s, total {results['c'][1]:.1f} s, store {store.stat().st_size:,} bytes")

    lines.append("")
    baseline = summary(results["a"][0])
    for key, (store, _) in results.items():
        rows = summary(store)
        counts = {k: v for row in rows[:2] for k, v in row.items()}
        same = rows == baseline
        lines.append(f"{key.upper()}: companies {counts['companies']:,}, with vector {counts['with_vector']:,}, OWNS {counts['owns']:,}; "
                     f"counts and first three vectors equal to A: {same}; vector top 3 for {PROBES}: {probe(store)}")
    speedup = results["a"][1] / results["b"][1]
    lines += ["", f"B against A: {speedup:.1f}x faster for the same graph and vectors"]
    args.output.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))
    shutil.rmtree(args.work)


if __name__ == "__main__":
    main()
