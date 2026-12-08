import json
import os
import subprocess
import time
from pathlib import Path

RELATE = os.environ.get("RELATE", str(Path.home() / ".local" / "bin" / "relate"))
PARTS = (("0", "1", "2"), ("3", "4", "5"), ("6", "7", "8"))
DIGITS = tuple(digit for part in PARTS for digit in part)


def quoted(values):
    return "[" + ", ".join(f"'{value}'" for value in values) + "]"


def part_filters():
    return [f"right(c.number, 1) IN {quoted(part)}" for part in PARTS] + [f"NOT right(c.number, 1) IN {quoted(DIGITS)}"]


def statement(returns, condition):
    return (f"MATCH (o)-[r:OWNS]->(c:Company) WHERE {condition} AND r.shares_lo IS NOT NULL AND r.shares_hi IS NOT NULL "
            f"RETURN {returns}")


def export_owns(database, returns, sink_path):
    started = time.perf_counter()
    peak = 0
    rows = 0
    with open(sink_path, "w") as sink:
        for condition in part_filters():
            process = subprocess.Popen(
                [RELATE, "--database", str(database), "--read-only", "--mode", "jsonl", "--timeout", "600000",
                 "--expression-memory-limit", "none", statement(returns, condition)],
                stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env={**os.environ, "RELATE_MAX_ROWS": "0"})
            for line in process.stdout:
                if line.startswith("{"):
                    sink.write(line)
                    rows += 1
            error = process.stderr.read()
            _, status, usage = os.wait4(process.pid, 0)
            if os.waitstatus_to_exitcode(status) != 0:
                raise RuntimeError(f"relate export failed: {error.strip()[:400]}")
            peak = max(peak, usage.ru_maxrss)
    return {"rows": rows, "seconds": time.perf_counter() - started, "peak": peak, "parts": len(part_filters())}


def read_rows(path):
    with open(path) as source:
        for line in source:
            yield json.loads(line)
