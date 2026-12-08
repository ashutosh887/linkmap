import argparse
import json
import os
import socket
import statistics
import subprocess
import sys
import time
import urllib.error
import urllib.request
from base64 import b64encode
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from search import ROOT, SEARCH_STATEMENT, fulltext_queries

TERMS = ["kentstone properties", "selvic shipping", "Müller cafe", "kala limited", "zzqxv unmatched"]
ROUNDS = 3
AUTH = "timing:timing"


class Server:
    def __init__(self, binary, store):
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            self.port = probe.getsockname()[1]
        environment = {**os.environ, "DO_NOT_TRACK": "1", "RELATE_MAX_ROWS": "0"}
        started = time.perf_counter()
        self.process = subprocess.Popen([binary, "serve", "--database", str(store), "--http", str(self.port), "--read-only", "--auth", AUTH],
                                        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=environment)
        deadline = time.monotonic() + 600
        while True:
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{self.port}/", timeout=5).read()
                break
            except OSError:
                if self.process.poll() is not None or time.monotonic() > deadline:
                    sys.exit(f"{binary} serve did not start")
                time.sleep(0.2)
        self.ready_ms = (time.perf_counter() - started) * 1000

    def run(self, statement, parameters):
        body = json.dumps({"statement": statement, "parameters": parameters}).encode()
        request = urllib.request.Request(f"http://127.0.0.1:{self.port}/db/neo4j/query/v2", data=body,
                                         headers={"Content-Type": "application/json", "Authorization": "Basic " + b64encode(AUTH.encode()).decode()})
        started = time.perf_counter()
        with urllib.request.urlopen(request, timeout=600) as response:
            answer = json.loads(response.read())
        elapsed = (time.perf_counter() - started) * 1000
        fields = answer["data"]["fields"]
        return [dict(zip(fields, values)) for values in answer["data"]["values"]], elapsed

    def stop(self):
        self.process.terminate()
        self.process.wait(timeout=60)


def search(server, text):
    total = 0.0
    for query in fulltext_queries(text):
        rows, elapsed = server.run(SEARCH_STATEMENT, {"q": query})
        total += elapsed
        if rows:
            return rows, total, query
    return [], total, None


def version(binary):
    completed = subprocess.run([binary, "--version"], capture_output=True, text=True)
    return completed.stdout.splitlines()[0] if completed.stdout else "unknown"


def measure(label, binary, store):
    server = Server(binary, store)
    lines = [f"{label}: {Path(binary).name}, {version(binary)}; serve ready in {server.ready_ms:.0f} ms"]
    timings = {term: [] for term in TERMS}
    answers = {}
    order = []
    try:
        companies = server.run("MATCH (c:Company) RETURN count(c) AS n", {})[0][0]["n"]
        for round_number in range(1, ROUNDS + 1):
            for term in TERMS:
                rows, elapsed, query = search(server, term)
                timings[term].append(elapsed)
                order.append((round_number, term, elapsed))
                answers.setdefault(term, ([row["number"] for row in rows], query))
    finally:
        server.stop()
    first_round, first_term, first_ms = order[0]
    later = [elapsed for _, _, elapsed in order[1:]]
    lines.append(f"  summary: {companies:,} companies; first search {first_ms:,.0f} ms; later searches median {statistics.median(later):,.1f} ms")
    lines.append(f"  first search in the process ({first_term!r}): {first_ms:.1f} ms")
    lines.append(f"  every later search, {len(later)} of them: median {statistics.median(later):.1f} ms (min {min(later):.1f}, max {max(later):.1f})")
    for term in TERMS:
        numbers, query = answers[term]
        series = ", ".join(f"{value:.1f}" for value in timings[term])
        lines.append(f"  {term!r}: rows {len(numbers)}, matched query {query!r}, ms per round {series}")
    return lines, {term: answers[term] for term in TERMS}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--bin", action="append", required=True, help="label=path to a relate binary")
    parser.add_argument("--database", default=str(ROOT / "linkmap.rl"))
    parser.add_argument("--output", default=str(ROOT / "results" / "search_timing_serve.txt"))
    parser.add_argument("--note", action="append", default=[], help="a line naming how a binary was built")
    args = parser.parse_args()
    binaries = dict(item.split("=", 1) for item in args.bin)
    lines = [
        f"database: {Path(args.database).name}, opened once by relate serve --read-only, index company_name FULLTEXT on Company.name (standard-folding)",
        f"search: scripts/search.py full-text logic over HTTP (queries/search_company.cypher, AND query then OR fallback), {len(TERMS)} terms x {ROUNDS} rounds in one process",
        "ms is client wall time per search, including HTTP; the server is started fresh for each binary",
        *args.note,
    ]
    results = {}
    for label, binary in binaries.items():
        block, answers = measure(label, binary, args.database)
        lines += block
        results[label] = answers
    labels = list(results)
    differing = [term for term in TERMS if any(results[label][term] != results[labels[0]][term] for label in labels[1:])]
    lines.append(f"answers compared across binaries: {len(TERMS) - len(differing)} of {len(TERMS)} terms return the same companies in the same order")
    Path(args.output).write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
