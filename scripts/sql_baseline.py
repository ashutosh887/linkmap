import argparse
import csv
import datetime
import json
import os
import platform
import shutil
import sqlite3
import statistics
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from owns_export import export_owns

ROOT = Path(__file__).resolve().parent.parent
DATABASE = ROOT / "linkmap.rl"
SCREEN = ROOT / "queries" / "ofac_50_all.cypher"
VERDICTS = ROOT / "results" / "sanctions_verdicts.tsv"
OUTPUT = ROOT / "results" / "sql_baseline.txt"
RELATE = os.environ.get("RELATE", str(Path.home() / ".local" / "bin" / "relate"))
STRONG = ("(coalesce(l.exact_id, false) OR (NOT coalesce(l.country_conflict, false) AND l.candidates = 1 "
          "AND (NOT l.alias_only OR l.match_strength = 'dob_match') AND NOT coalesce(l.name_lead, false) AND size(split(l.normalised_name, ' ')) >= 2))")
EDGE_COLUMNS = ("elementId(o) AS owner, o.number AS owner_number, elementId(c) AS owned, "
                "c.number AS owned_number, r.shares_lo AS lo, r.shares_hi AS hi")
LISTED_STATEMENT = (f"MATCH (n)-[l:LISTED_AS]->(:Sanctioned) WHERE {STRONG} "
                    "RETURN DISTINCT elementId(n) AS node, labels(n)[0] AS label, n.number AS number")
OPEN_STATEMENT = "RETURN 1 AS one"
HOPS = 6
ROUNDS = 8
RING_MEMBER = "00238937"
RUNAWAY_SECONDS = 10
RUNAWAY_ROWS = 5_000_000
TOLERANCE = 1e-9
FIXTURE_EDGES = ((1, 2, 75, 100), (2, 3, 25, 50), (1, 3, 25, 50), (3, 4, 75, 100), (4, 2, 25, 50))


def node_id(element_id):
    return int(element_id.rsplit("n", 1)[1])


def child(command):
    started = time.perf_counter()
    process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                               env={**os.environ, "RELATE_MAX_ROWS": "0"})
    output = process.stdout.read()
    error = process.stderr.read()
    _, status, usage = os.wait4(process.pid, 0)
    process.returncode = os.waitstatus_to_exitcode(status)
    wall = time.perf_counter() - started
    if process.returncode != 0:
        raise RuntimeError(f"{command[0]} exited {process.returncode}: {error.strip()[:400]}")
    return output, wall, usage.ru_maxrss


def relate_command(statement, timings=False):
    command = [RELATE, "--database", str(DATABASE), "--read-only", "--mode", "jsonl", "--timeout", "600000",
               "--expression-memory-limit", "none"]
    return command + (["--timings"] if timings else []) + [statement]


def parse_jsonl(text):
    rows, timing = [], None
    for line in text.splitlines():
        if not line.startswith("{"):
            continue
        row = json.loads(line)
        if "timings" in row:
            timing = row["timings"]
        else:
            rows.append(row)
    return rows, timing


def export(workdir):
    edges_path = workdir / "owns.jsonl"
    exported = export_owns(DATABASE, EDGE_COLUMNS, edges_path)
    listed_text, listed_wall, _ = child(relate_command(LISTED_STATEMENT))
    listed_rows, _ = parse_jsonl(listed_text)
    numbers = {}
    tsv_path = workdir / "owns.tsv"
    count = 0
    with edges_path.open() as source, tsv_path.open("w") as sink:
        for line in source:
            if not line.startswith("{"):
                continue
            row = json.loads(line)
            owner, owned = node_id(row["owner"]), node_id(row["owned"])
            if row["owner_number"] is not None:
                numbers[owner] = row["owner_number"]
            numbers[owned] = row["owned_number"]
            sink.write(f"{owner}\t{owned}\t{row['lo']}\t{row['hi']}\n")
            count += 1
    listed = sorted(node_id(row["node"]) for row in listed_rows)
    for row in listed_rows:
        if row["number"] is not None:
            numbers[node_id(row["node"])] = row["number"]
    listed_path = workdir / "listed.tsv"
    listed_path.write_text("".join(f"{node}\n" for node in listed))
    nodes_path = workdir / "nodes.tsv"
    with nodes_path.open("w") as sink:
        for node, number in numbers.items():
            sink.write(f"{node}\t{number}\n")
    return {
        "edges": count, "listed": len(listed),
        "listed_companies": sum(row["label"] == "Company" for row in listed_rows),
        "listed_persons": sum(row["label"] == "Person" for row in listed_rows),
        "edges_wall": exported["seconds"], "listed_wall": listed_wall, "edges_rss": exported["peak"], "parts": exported["parts"],
        "edges_bytes": edges_path.stat().st_size, "tsv_bytes": tsv_path.stat().st_size,
    }


def unrolled_sql(materialized):
    hint = "MATERIALIZED " if materialized else ""
    parts = [
        f"walk(node, depth) AS (SELECT node, 0 FROM listed UNION SELECT e.owned, w.depth + 1 FROM walk w "
        f"JOIN edge e ON e.owner = w.node WHERE w.depth < {HOPS})",
        f"closure AS {hint}(SELECT DISTINCT node FROM walk WHERE depth > 0)",
        f"lo0 AS {hint}(SELECT node FROM listed)",
        f"hi0 AS {hint}(SELECT node FROM listed)",
    ]
    for step in range(1, ROUNDS + 1):
        for bound, column in (("lo", "lo"), ("hi", "hi")):
            previous = f"{bound}{step - 1}"
            parts.append(
                f"{bound}{step} AS {hint}(SELECT node FROM {previous} UNION SELECT c.node FROM closure c "
                f"JOIN edge e ON e.owned = c.node WHERE e.owner IN (SELECT node FROM {previous}) "
                f"AND c.node NOT IN (SELECT node FROM {previous}) GROUP BY c.node HAVING sum(e.{column}) >= 50)")
    parts.append(
        f"stakes AS {hint}(SELECT c.node AS target, e.owner AS owner, "
        f"CASE WHEN e.owner IN (SELECT node FROM lo{ROUNDS}) THEN e.lo ELSE 0 END AS lo, e.hi AS hi "
        f"FROM closure c JOIN edge e ON e.owned = c.node WHERE e.owner IN (SELECT node FROM hi{ROUNDS}))")
    parts.append("verdict AS (SELECT target, CASE WHEN sum(lo) > 100 THEN 100.0 ELSE sum(lo) * 1.0 END AS lo_pct, "
                 "CASE WHEN sum(hi) > 100 THEN 100.0 ELSE sum(hi) * 1.0 END AS hi_pct, "
                 "count(DISTINCT owner) AS owners FROM stakes GROUP BY target)")
    return ("WITH RECURSIVE " + ",\n".join(parts) +
            "\nSELECT n.number, v.lo_pct, v.hi_pct, v.owners FROM verdict v JOIN node n ON n.node = v.target "
            "WHERE v.hi_pct >= 50 ORDER BY n.number")


FINAL_FROM_TABLES = (
    "WITH stakes AS (SELECT e.owned AS target, e.owner AS owner, "
    "CASE WHEN e.owner IN (SELECT node FROM blocked_lo) THEN e.lo ELSE 0 END AS lo, e.hi AS hi "
    "FROM edge e WHERE e.owner IN (SELECT node FROM blocked_hi)), "
    "verdict AS (SELECT target, CASE WHEN sum(lo) > 100 THEN 100.0 ELSE sum(lo) * 1.0 END AS lo_pct, "
    "CASE WHEN sum(hi) > 100 THEN 100.0 ELSE sum(hi) * 1.0 END AS hi_pct, count(DISTINCT owner) AS owners "
    "FROM stakes GROUP BY target) "
    "SELECT n.number, v.lo_pct, v.hi_pct, v.owners FROM verdict v JOIN node n ON n.node = v.target "
    "WHERE v.hi_pct >= 50 ORDER BY n.number")


def sqlite_load(workdir):
    connection = sqlite3.connect(":memory:")
    connection.executescript(
        "CREATE TABLE edge(owner INTEGER, owned INTEGER, lo REAL, hi REAL);"
        "CREATE TABLE listed(node INTEGER PRIMARY KEY);"
        "CREATE TABLE node(node INTEGER PRIMARY KEY, number TEXT);")
    with (workdir / "owns.tsv").open() as handle:
        connection.executemany("INSERT INTO edge VALUES (?, ?, ?, ?)",
                               ((int(a), int(b), float(c), float(d)) for a, b, c, d in csv.reader(handle, delimiter="\t")))
    with (workdir / "listed.tsv").open() as handle:
        connection.executemany("INSERT INTO listed VALUES (?)", ((int(line),) for line in handle))
    with (workdir / "nodes.tsv").open() as handle:
        connection.executemany("INSERT INTO node VALUES (?, ?)", ((int(a), b) for a, b in csv.reader(handle, delimiter="\t")))
    connection.executescript("CREATE INDEX edge_owner ON edge(owner); CREATE INDEX edge_owned ON edge(owned);")
    connection.commit()
    return connection


def sqlite_fixpoint(connection):
    rounds = 0
    connection.executescript(
        "DROP TABLE IF EXISTS blocked_lo; DROP TABLE IF EXISTS blocked_hi;"
        "CREATE TEMP TABLE blocked_lo(node INTEGER PRIMARY KEY); CREATE TEMP TABLE blocked_hi(node INTEGER PRIMARY KEY);"
        "INSERT INTO blocked_lo SELECT node FROM listed; INSERT INTO blocked_hi SELECT node FROM listed;")
    while True:
        rounds += 1
        added = 0
        for table, column in (("blocked_lo", "lo"), ("blocked_hi", "hi")):
            cursor = connection.execute(
                f"INSERT INTO {table} SELECT e.owned FROM edge e WHERE e.owner IN (SELECT node FROM {table}) "
                f"AND e.owned NOT IN (SELECT node FROM {table}) GROUP BY e.owned HAVING sum(e.{column}) >= 50")
            added += cursor.rowcount
        if added == 0:
            break
    rows = connection.execute(FINAL_FROM_TABLES).fetchall()
    return rows, rounds


def sqlite_recursive_aggregate(connection):
    try:
        connection.execute("WITH RECURSIVE b(node) AS (SELECT node FROM listed UNION SELECT e.owned FROM edge e "
                           "JOIN b ON b.node = e.owner GROUP BY e.owned HAVING sum(e.lo) >= 50) SELECT count(*) FROM b").fetchall()
        return "accepted"
    except sqlite3.Error as error:
        return f"rejected: {error}"


def ring_node(connection):
    row = connection.execute("SELECT node FROM node WHERE number = ?", (RING_MEMBER,)).fetchone()
    return row[0]


def sqlite_runaway(connection, start):
    cursor = connection.execute(
        "WITH RECURSIVE walk(node, depth) AS (SELECT ?, 0 UNION ALL SELECT e.owned, w.depth + 1 FROM walk w "
        "JOIN edge e ON e.owner = w.node) SELECT node, depth FROM walk", (start,))
    started = time.perf_counter()
    rows, deepest = 0, 0
    for _, depth in cursor:
        rows += 1
        deepest = max(deepest, depth)
        if rows % 10000 == 0 and (time.perf_counter() - started > RUNAWAY_SECONDS or rows >= RUNAWAY_ROWS):
            break
    finished = cursor.fetchone() is None
    return rows, deepest, time.perf_counter() - started, finished


def sqlite_set_walk(connection, start):
    started = time.perf_counter()
    count = connection.execute(
        "WITH RECURSIVE walk(node) AS (SELECT ? UNION SELECT e.owned FROM walk w JOIN edge e ON e.owner = w.node) "
        "SELECT count(*) FROM walk", (start,)).fetchone()[0]
    return count, time.perf_counter() - started


def sqlite_paths(connection):
    out = []
    for depth in range(1, HOPS + 1):
        paths = connection.execute(
            "WITH RECURSIVE walk(node, depth) AS (SELECT node, 0 FROM listed UNION ALL SELECT e.owned, w.depth + 1 "
            "FROM walk w JOIN edge e ON e.owner = w.node WHERE w.depth < ?) "
            "SELECT count(*), count(DISTINCT node) FROM walk WHERE depth > 0", (depth,)).fetchone()
        out.append((depth, *paths))
    return out


def sqlite_ring_paths(connection, start):
    out = []
    for depth in (6, 12, 24, 48):
        started = time.perf_counter()
        paths = connection.execute(
            "WITH RECURSIVE walk(node, depth) AS (SELECT ?, 0 UNION ALL SELECT e.owned, w.depth + 1 "
            "FROM walk w JOIN edge e ON e.owner = w.node WHERE w.depth < ?) "
            "SELECT count(*), count(DISTINCT node) FROM walk", (start, depth)).fetchone()
        out.append((depth, *paths, time.perf_counter() - started))
    return out


def timed(function, runs):
    seconds, result = [], None
    for _ in range(runs):
        started = time.perf_counter()
        result = function()
        seconds.append(time.perf_counter() - started)
    return result, seconds


def engine_sqlite(workdir, runs):
    report = {"version": sqlite3.sqlite_version}
    connection, load_seconds = None, []
    for _ in range(runs):
        if connection is not None:
            connection.close()
        started = time.perf_counter()
        connection = sqlite_load(workdir)
        load_seconds.append(time.perf_counter() - started)
    report["load"] = load_seconds
    statement = unrolled_sql(True)
    rows, seconds = timed(lambda: connection.execute(statement).fetchall(), runs)
    report["unrolled"] = {"rows": rows, "seconds": seconds}
    (rows, rounds), seconds = timed(lambda: sqlite_fixpoint(connection), runs)
    report["fixpoint"] = {"rows": rows, "seconds": seconds, "rounds": rounds}
    report["recursive_aggregate"] = sqlite_recursive_aggregate(connection)
    start = ring_node(connection)
    report["runaway"] = sqlite_runaway(connection, start)
    report["set_walk"] = sqlite_set_walk(connection, start)
    report["paths"] = sqlite_paths(connection)
    report["ring_paths"] = sqlite_ring_paths(connection, start)
    report["db_bytes"] = connection.execute("SELECT page_count * page_size FROM pragma_page_count(), pragma_page_size()").fetchone()[0]
    return report


def duckdb_load(duckdb, workdir):
    connection = duckdb.connect(":memory:")
    connection.execute(f"CREATE TABLE edge AS SELECT * FROM read_csv('{workdir / 'owns.tsv'}', delim='\t', header=false, "
                       "columns={'owner': 'BIGINT', 'owned': 'BIGINT', 'lo': 'DOUBLE', 'hi': 'DOUBLE'})")
    connection.execute(f"CREATE TABLE listed AS SELECT * FROM read_csv('{workdir / 'listed.tsv'}', header=false, "
                       "columns={'node': 'BIGINT'})")
    connection.execute(f"CREATE TABLE node AS SELECT * FROM read_csv('{workdir / 'nodes.tsv'}', delim='\t', header=false, "
                       "columns={'node': 'BIGINT', 'number': 'VARCHAR'})")
    return connection


def duckdb_keyed(connection):
    for table, column in (("blocked_lo", "lo"), ("blocked_hi", "hi")):
        connection.execute(
            f"CREATE OR REPLACE TEMP TABLE {table} AS WITH RECURSIVE b(node) USING KEY (node) AS ("
            f"SELECT node FROM listed UNION SELECT e.owned FROM edge e JOIN recurring.b r ON r.node = e.owner "
            f"WHERE e.owned NOT IN (SELECT node FROM recurring.b) AND EXISTS (SELECT 1 FROM b) "
            f"GROUP BY e.owned HAVING sum(e.{column}) >= 50) SELECT node FROM b")
    return connection.execute(FINAL_FROM_TABLES).fetchall()


def duckdb_naive(connection):
    for table, column in (("blocked_lo", "lo"), ("blocked_hi", "hi")):
        connection.execute(
            f"CREATE OR REPLACE TEMP TABLE {table} AS WITH RECURSIVE b(node) AS ("
            f"SELECT node FROM listed UNION SELECT e.owned FROM edge e JOIN b ON b.node = e.owner "
            f"GROUP BY e.owned HAVING sum(e.{column}) >= 50) SELECT node FROM b")
    return connection.execute(FINAL_FROM_TABLES).fetchall()


def duckdb_runaway(connection):
    timer = threading.Timer(RUNAWAY_SECONDS, connection.interrupt)
    started = time.perf_counter()
    timer.start()
    try:
        connection.execute(
            "WITH RECURSIVE b(node) USING KEY (node) AS (SELECT node FROM listed UNION SELECT e.owned FROM edge e "
            "JOIN recurring.b r ON r.node = e.owner GROUP BY e.owned HAVING sum(e.lo) >= 50) SELECT count(*) FROM b").fetchall()
        outcome = "finished"
    except Exception as error:
        outcome = f"interrupted ({type(error).__name__})"
    finally:
        timer.cancel()
    return outcome, time.perf_counter() - started


def duckdb_fixture(duckdb):
    connection = duckdb.connect(":memory:")
    connection.execute("CREATE TABLE edge(owner BIGINT, owned BIGINT, lo DOUBLE, hi DOUBLE)")
    connection.execute("INSERT INTO edge VALUES " + ", ".join(f"({a}, {b}, {c}, {d})" for a, b, c, d in FIXTURE_EDGES))
    connection.execute("CREATE TABLE listed AS SELECT 1::BIGINT AS node")
    connection.execute("CREATE TABLE node AS SELECT range AS node, CAST(range AS VARCHAR) AS number FROM range(1, 5)")
    naive = connection.execute(
        "WITH RECURSIVE b(node) AS (SELECT node FROM listed UNION SELECT e.owned FROM edge e JOIN b ON b.node = e.owner "
        "GROUP BY e.owned HAVING sum(e.lo) >= 50) SELECT count(*) FROM b").fetchone()[0]
    keyed = connection.execute(
        "WITH RECURSIVE b(node) USING KEY (node) AS (SELECT node FROM listed UNION SELECT e.owned FROM edge e "
        "JOIN recurring.b r ON r.node = e.owner WHERE e.owned NOT IN (SELECT node FROM recurring.b) AND EXISTS (SELECT 1 FROM b) "
        "GROUP BY e.owned HAVING sum(e.lo) >= 50) SELECT count(*) FROM b").fetchone()[0]
    return naive, keyed


def engine_duckdb(workdir, runs):
    import duckdb
    report = {"version": duckdb.__version__}
    connection, load_seconds = None, []
    for _ in range(runs):
        if connection is not None:
            connection.close()
        started = time.perf_counter()
        connection = duckdb_load(duckdb, workdir)
        load_seconds.append(time.perf_counter() - started)
    report["load"] = load_seconds
    statement = unrolled_sql(True)
    rows, seconds = timed(lambda: connection.execute(statement).fetchall(), runs)
    report["unrolled"] = {"rows": rows, "seconds": seconds}
    rows, seconds = timed(lambda: duckdb_keyed(connection), runs)
    report["keyed"] = {"rows": rows, "seconds": seconds}
    rows, seconds = timed(lambda: duckdb_naive(connection), runs)
    report["naive"] = {"rows": rows, "seconds": seconds}
    report["runaway"] = duckdb_runaway(connection)
    report["fixture"] = duckdb_fixture(duckdb)
    return report


def run_engine(engine, workdir, runs, python):
    output, wall, rss = child([python, str(Path(__file__).resolve()), "--engine", engine,
                               "--workdir", str(workdir), "--runs", str(runs)])
    return json.loads(output), wall, rss


def relate_runs(runs):
    screen = SCREEN.read_text()
    results = []
    for _ in range(runs):
        text, wall, rss = child(relate_command(screen, timings=True))
        rows, timing = parse_jsonl(text)
        results.append((rows, wall, rss, timing))
    opens = [child(relate_command(OPEN_STATEMENT, timings=True))[1] for _ in range(runs)]
    return results, opens


def view(rows):
    return {row[0]: (float(row[1]), float(row[2])) for row in rows}


def match(name, got, expected):
    if set(got) != set(expected):
        return f"{name}: rows {len(got)} vs relate {len(expected)}; only sql {sorted(set(got) - set(expected))}; only relate {sorted(set(expected) - set(got))}"
    bad = [number for number in got if abs(got[number][0] - expected[number][0]) > TOLERANCE
           or abs(got[number][1] - expected[number][1]) > TOLERANCE]
    return f"{name}: identical" if not bad else f"{name}: same rows, lo/hi differ on {bad}"


def confirmed(rows):
    return sorted(number for number, (lo, _) in rows.items() if lo >= 50)


def median(values):
    return statistics.median(values)


def fmt_seconds(values):
    return f"median {median(values):.4f} s (runs: {', '.join(f'{value:.4f}' for value in values)})"


def machine():
    def sysctl(name):
        try:
            return subprocess.run(["sysctl", "-n", name], capture_output=True, text=True).stdout.strip()
        except OSError:
            return ""
    memory = sysctl("hw.memsize")
    return [
        f"machine: {sysctl('machdep.cpu.brand_string') or platform.processor()}, {os.cpu_count()} cores, "
        f"{int(memory) / 2**30:.0f} GiB RAM, {platform.system()} {platform.mac_ver()[0] or platform.release()} {platform.machine()}",
        f"python: {platform.python_version()}",
    ]


def load_line():
    one, five, fifteen = os.getloadavg()
    return f"{one:.1f} {five:.1f} {fifteen:.1f}"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--runs", type=int, default=5)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    parser.add_argument("--workdir", type=Path)
    parser.add_argument("--engine", choices=("sqlite", "duckdb"))
    parser.add_argument("--duckdb-python", default=os.environ.get("DUCKDB_PYTHON", ""))
    args = parser.parse_args()

    if args.engine:
        report = engine_sqlite(args.workdir, args.runs) if args.engine == "sqlite" else engine_duckdb(args.workdir, args.runs)
        print(json.dumps(report))
        return

    started = time.perf_counter()
    workdir = Path(tempfile.mkdtemp(prefix="linkmap-sql-"))
    loads = [f"load average at start: {load_line()}"]
    relate_version = subprocess.run([RELATE, "--version"], capture_output=True, text=True).stdout.splitlines()[0]
    try:
        exported = export(workdir)
        relate_results, opens = relate_runs(args.runs)
        loads.append(f"load average after relate runs: {load_line()}")
        relate_rows = view([(row["number"], row["lo_pct"], row["hi_pct"]) for row in relate_results[0][0]])
        relate_stable = all(view([(row["number"], row["lo_pct"], row["hi_pct"]) for row in rows]) == relate_rows
                            for rows, *_ in relate_results)
        sqlite_report, sqlite_wall, sqlite_rss = run_engine("sqlite", workdir, args.runs, sys.executable)
        loads.append(f"load average after sqlite: {load_line()}")
        duckdb_report = None
        duckdb_python = args.duckdb_python or sys.executable
        try:
            duckdb_report, duckdb_wall, duckdb_rss = run_engine("duckdb", workdir, args.runs, duckdb_python)
            loads.append(f"load average after duckdb: {load_line()}")
        except RuntimeError as error:
            duckdb_error = str(error)
    finally:
        shutil.rmtree(workdir, ignore_errors=True)

    with VERDICTS.open() as handle:
        committed = sorted(row["number"] for row in csv.DictReader(handle, delimiter="\t") if row["ofac_verdict"] == "blocked")
    relate_blocked = confirmed(relate_rows)
    engine_ms = [timing["elapsed_ms"] / 1000 for *_, timing in relate_results]
    relate_wall = [wall for _, wall, _, _ in relate_results]
    relate_rss = max(rss for _, _, rss, _ in relate_results)

    sqlite_unrolled = view(sqlite_report["unrolled"]["rows"])
    sqlite_fix = view(sqlite_report["fixpoint"]["rows"])
    lines = [
        "SQL baseline: the OFAC 50% aggregated-ownership walk as recursive SQL, against Relate on the same machine",
        f"date: {datetime.datetime.now().astimezone().isoformat(timespec='seconds')}",
        *machine(),
        f"relate: {relate_version}; sqlite: {sqlite_report['version']}; duckdb: {duckdb_report['version'] if duckdb_report else 'not run'}",
        f"store: {DATABASE.name} opened --read-only; statement: queries/{SCREEN.name} ({HOPS} OWNS hops, {ROUNDS} simultaneous rounds)",
        f"runs per measurement: {args.runs}; times are wall-clock medians; peak memory is the max resident set of the process",
        *loads,
        "",
        "data: exported once from the store by relate (read-only), so SQL gets exactly the edges and matches Relate uses",
        f"OWNS edges with a share band: {exported['edges']} ({exported['edges_bytes'] / 2**20:.1f} MiB JSONL, {exported['tsv_bytes'] / 2**20:.1f} MiB TSV)",
        f"strongly listed parties: {exported['listed']} ({exported['listed_companies']} companies, {exported['listed_persons']} persons)",
        f"export: edges {exported['edges_wall']:.1f} s in {exported['parts']} relate statements split on the owned company number's last character "
        f"(peak {exported['edges_rss'] / 2**20:.0f} MiB per process; each needs --expression-memory-limit none, the default 256 MB cap rejects "
        f"a large result), listed parties {exported['listed_wall']:.1f} s",
        "",
        "HEADLINE",
        f"relate: blocked (lo >= 50) {len(relate_blocked)}, hi >= 50 {len(relate_rows)}; committed results/sanctions_verdicts.tsv blocked {len(committed)}, "
        f"same ids: {relate_blocked == committed}",
        f"sqlite unrolled ({HOPS} hops, {ROUNDS} rounds, one statement): blocked {len(confirmed(sqlite_unrolled))}, hi >= 50 {len(sqlite_unrolled)}, "
        f"same ids as relate: {confirmed(sqlite_unrolled) == relate_blocked}",
        f"sqlite fixpoint (loop driven from Python, no hop limit): blocked {len(confirmed(sqlite_fix))}, hi >= 50 {len(sqlite_fix)}, "
        f"same ids as relate: {confirmed(sqlite_fix) == relate_blocked}",
    ]
    if duckdb_report:
        duck_unrolled = view(duckdb_report["unrolled"]["rows"])
        duck_keyed = view(duckdb_report["keyed"]["rows"])
        duck_naive = view(duckdb_report["naive"]["rows"])
        lines += [
            f"duckdb unrolled ({HOPS} hops, {ROUNDS} rounds, one statement): blocked {len(confirmed(duck_unrolled))}, hi >= 50 {len(duck_unrolled)}, "
            f"same ids as relate: {confirmed(duck_unrolled) == relate_blocked}",
            f"duckdb USING KEY recursive fixpoint (no hop limit): blocked {len(confirmed(duck_keyed))}, hi >= 50 {len(duck_keyed)}, "
            f"same ids as relate: {confirmed(duck_keyed) == relate_blocked}",
            f"duckdb plain recursive CTE with GROUP BY in the recursive step: blocked {len(confirmed(duck_naive))}, hi >= 50 {len(duck_naive)}, "
            f"same ids as relate: {confirmed(duck_naive) == relate_blocked}",
        ]
    lines += [
        f"relate statement, engine time from --timings: {fmt_seconds(engine_ms)}",
        f"relate whole process (open store + statement + print): {fmt_seconds(relate_wall)}",
        f"relate open store + RETURN 1 (whole process): {fmt_seconds(opens)}",
        f"sqlite load TSV into :memory: + 2 indexes: {fmt_seconds(sqlite_report['load'])}",
        f"sqlite unrolled statement: {fmt_seconds(sqlite_report['unrolled']['seconds'])}",
        f"sqlite Python-driven fixpoint + verdict: {fmt_seconds(sqlite_report['fixpoint']['seconds'])}",
    ]
    if duckdb_report:
        lines += [
            f"duckdb load TSV into :memory:: {fmt_seconds(duckdb_report['load'])}",
            f"duckdb unrolled statement: {fmt_seconds(duckdb_report['unrolled']['seconds'])}",
            f"duckdb USING KEY fixpoint + verdict: {fmt_seconds(duckdb_report['keyed']['seconds'])}",
            f"duckdb plain recursive + verdict: {fmt_seconds(duckdb_report['naive']['seconds'])}",
        ]
    lines += [
        f"peak memory: relate statement process {relate_rss / 2**20:.0f} MiB; sqlite process {sqlite_rss / 2**20:.0f} MiB "
        f"(in-memory database {sqlite_report['db_bytes'] / 2**20:.0f} MiB)"
        + (f"; duckdb process {duckdb_rss / 2**20:.0f} MiB" if duckdb_report else ""),
        f"whole engine process wall time ({args.runs} loads and every measurement below): sqlite {sqlite_wall:.1f} s"
        + (f", duckdb {duckdb_wall:.1f} s" if duckdb_report else ""),
        f"from files to answer, one process: relate open + statement {median(relate_wall):.1f} s; sqlite load + unrolled statement "
        f"{median(sqlite_report['load']) + median(sqlite_report['unrolled']['seconds']):.1f} s"
        + (f"; duckdb load + unrolled statement {median(duckdb_report['load']) + median(duckdb_report['unrolled']['seconds']):.1f} s" if duckdb_report else "")
        + " (the TSV export from relate above is not counted)",
        f"engine time alone: relate {median(engine_ms) * 1000:.1f} ms; sqlite unrolled {median(sqlite_report['unrolled']['seconds']) * 1000:.1f} ms"
        + (f"; duckdb unrolled {median(duckdb_report['unrolled']['seconds']) * 1000:.1f} ms" if duckdb_report else ""),
        "",
        "agreement on every row with hi >= 50 (number, lo, hi), relate as reference",
        f"relate identical across its {args.runs} runs: {relate_stable}",
        match("sqlite unrolled", sqlite_unrolled, relate_rows),
        match("sqlite fixpoint", sqlite_fix, relate_rows),
    ]
    if duckdb_report:
        lines += [match("duckdb unrolled", duck_unrolled, relate_rows), match("duckdb USING KEY fixpoint", duck_keyed, relate_rows),
                  match("duckdb plain recursive", duck_naive, relate_rows)]
    runaway_rows, runaway_depth, runaway_seconds, runaway_finished = sqlite_report["runaway"]
    set_count, set_seconds = sqlite_report["set_walk"]
    lines += [
        "",
        "where SQL gives up or needs hand-holding (each measured above or here)",
        f"1. aggregation inside recursion: sqlite {sqlite_report['recursive_aggregate']}. The 50% test needs sum() over all blocked owners, "
        "so sqlite cannot express the fixpoint as one recursive CTE: either unroll a fixed number of rounds into chained CTEs "
        f"({ROUNDS} here, the same bound the Cypher statement uses) or loop from the host language "
        f"(the loop took {sqlite_report['fixpoint']['rounds']} passes to reach no change).",
    ]
    if duckdb_report:
        lines.append(
            "2. duckdb accepts GROUP BY in a plain recursive step, but each step sees only the rows added by the previous step, "
            "so stakes held by owners blocked in different rounds are not summed together. On this snapshot it happens to give "
            f"the right answer ({match('result', duck_naive, relate_rows)}); on a 4-company fixture (listed 1 owns 2 at 75-100; 3 is owned "
            "25-50 by 1 and 25-50 by 2; 3 owns 4 at 75-100) it finds "
            f"{duckdb_report['fixture'][0]} blocked parties where the fixpoint finds {duckdb_report['fixture'][1]}. "
            "The correct single statement needs duckdb's USING KEY with recurring.<cte> (1.3 and later, not standard SQL) and an explicit "
            "NOT IN guard: without the guard the same statement re-emits its rows forever "
            f"({duckdb_report['runaway'][0]} after {duckdb_report['runaway'][1]:.1f} s).")
    lines += [
        f"3. cycles: from {RING_MEMBER} (a member of an ownership ring in results/ownership_rings.txt) an unbounded UNION ALL walk "
        f"{'finished' if runaway_finished else 'was still producing rows when stopped'}: {runaway_rows} rows, depth {runaway_depth}, "
        f"after {runaway_seconds:.1f} s. UNION (set semantics) ends: {set_count} distinct companies in {set_seconds:.3f} s, "
        "but it drops depth, so a hop bound needs (node, depth) rows that re-enter every ring once per depth.",
        f"4. path multiplication from {RING_MEMBER}, UNION ALL with a depth bound (rows vs distinct companies, seconds): "
        + "; ".join(f"depth {depth}: {rows} rows, {distinct} distinct, {seconds:.3f} s" for depth, rows, distinct, seconds in sqlite_report["ring_paths"]),
        "5. path multiplication from the listed parties, UNION ALL by depth bound (rows vs distinct companies): "
        + "; ".join(f"{depth}: {rows}/{distinct}" for depth, rows, distinct in sqlite_report["paths"]),
        f"6. depth: the unrolled statement, like the Cypher one, stops at {HOPS} hops and {ROUNDS} rounds; the Python-driven sqlite loop "
        f"has no bound: {match('unbounded vs bounded', sqlite_fix, sqlite_unrolled)}.",
        "",
        f"seconds: total {time.perf_counter() - started:.0f}",
    ]
    if not duckdb_report:
        lines.append(f"duckdb not run: {duckdb_error}")
    args.output.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
