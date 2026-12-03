import argparse
import gzip
import json
import os
import re
import socket
import statistics
import subprocess
import sys
import time
import urllib.error
import urllib.request
from base64 import b64encode
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")

sys.path.insert(0, str(Path(__file__).resolve().parent))
from hybrid_search_build import VECTOR_INDEX, search_key
from person_matching import trigram_vector
from search import HYBRID_STATEMENT, SEARCH_STATEMENT, fulltext_queries, fuse, hybrid_queries

ROOT = Path(__file__).resolve().parent.parent
NAMES = ROOT / "web" / "public" / "names"
SEED = 20261203
PER_KIND = 40
SUFFIXES = {"LIMITED", "LTD", "LLP", "PLC"}
LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
AUTH = "eval:eval"
SOURCE_LIMIT = 50
RESULT_LIMIT = 10
RRF_CONSTANT = 60
FUZZY_MIN_LENGTH = 5
WORD = re.compile(r"[A-Za-z0-9]+")
VECTOR_STATEMENT = (f"MATCH (c:Company) SEARCH c IN (VECTOR INDEX {VECTOR_INDEX} FOR $v LIMIT {RESULT_LIMIT}) SCORE AS score "
                    "RETURN c.number AS number, c.name AS name, score")
COMBINE_STATEMENT = (f"MATCH (c:Company) SEARCH c IN (COMBINE (FULLTEXT INDEX company_name FOR $q LIMIT {SOURCE_LIMIT} WEIGHT 1, "
                     f"VECTOR INDEX {VECTOR_INDEX} FOR $v LIMIT {SOURCE_LIMIT} WEIGHT 1) USING WRRF WITH CONSTANT {RRF_CONSTANT} LIMIT {RESULT_LIMIT}) "
                     "SCORE AS score RETURN c.number AS number, c.name AS name, score")
CALL_FORM_STATEMENT = f"""CALL () {{
  MATCH (c:Company)
  SEARCH c IN (FULLTEXT INDEX company_name FOR $q LIMIT {SOURCE_LIMIT}) SCORE AS score
  WITH c ORDER BY score DESC, elementId(c)
  WITH collect(c) AS found
  UNWIND range(0, size(found) - 1) AS rank
  RETURN found[rank] AS c, rank
  UNION ALL
  MATCH (c:Company)
  SEARCH c IN (VECTOR INDEX {VECTOR_INDEX} FOR $v LIMIT {SOURCE_LIMIT}) SCORE AS score
  WITH c ORDER BY score DESC, elementId(c)
  WITH collect(c) AS found
  UNWIND range(0, size(found) - 1) AS rank
  RETURN found[rank] AS c, rank
}}
WITH c, sum(1.0 / ({RRF_CONSTANT} + rank + 1)) AS score
RETURN c.number AS number, c.name AS name, score
ORDER BY score DESC, elementId(c)
LIMIT {RESULT_LIMIT}"""


class Lcg:
    def __init__(self, seed):
        self.state = seed

    def random(self):
        self.state = (self.state * 1664525 + 1013904223) % 2 ** 32
        return self.state / 2 ** 32

    def pick(self, items):
        return items[int(self.random() * len(items))]

    def shuffle(self, items):
        copy = list(items)
        for at in range(len(copy) - 1, 0, -1):
            other = int(self.random() * (at + 1))
            copy[at], copy[other] = copy[other], copy[at]
        return copy


def normalise_name(text):
    return re.sub(r"[^A-Z0-9]", "", text.upper())


def eval_queries():
    manifest = json.loads((NAMES / "manifest.json").read_text())
    chunks = [json.loads(gzip.decompress((NAMES / f"{position:03d}.json.gz").read_bytes())) for position in range(len(manifest["starts"]))]
    rng = Lcg(SEED)
    key_counts = {}
    for chunk in chunks:
        for row in chunk:
            key = normalise_name(row[1])
            key_counts[key] = key_counts.get(key, 0) + 1
    pool = []
    for chunk in chunks:
        for number, name, owned in chunk:
            if owned != 1 or key_counts[normalise_name(name)] != 1:
                continue
            all_words = [word for word in re.split(r"[^A-Z0-9]+", name.upper()) if word]
            core = [word for word in all_words if word not in SUFFIXES]
            if len(core) < 2 or len(core) > 5 or not any(len(word) >= 5 for word in core) or len(all_words) == len(core):
                continue
            if not re.fullmatch(r"[\x20-\x7e]+", name):
                continue
            pool.append({"number": number, "name": name, "all": all_words, "core": core})

    def typo(word):
        at = 1 + int(rng.random() * (len(word) - 2))
        kind = int(rng.random() * 4)
        if kind == 0:
            return word[:at] + word[at + 1:]
        if kind == 1:
            return word[:at] + rng.pick(LETTERS) + word[at + 1:]
        if kind == 2:
            return word[:at] + rng.pick(LETTERS) + word[at:]
        return word[:at] + word[at + 1] + word[at] + word[at + 2:]

    def typo_of(words):
        long = [(word, at) for at, word in enumerate(words) if len(word) >= 5]
        word, at = rng.pick(long)
        copy = list(words)
        copy[at] = typo(word)
        return copy

    def reorder(words):
        shuffled = rng.shuffle(words)
        if " ".join(shuffled) == " ".join(words):
            shuffled = words[1:] + [words[0]]
        return shuffled

    kinds = [
        ("typo in one word", lambda entry: typo_of(entry["all"])),
        ("LIMITED dropped", lambda entry: entry["core"]),
        ("tokens reordered", lambda entry: reorder(entry["core"])),
        ("typo and LIMITED dropped", lambda entry: typo_of(entry["core"])),
        ("typo and tokens reordered", lambda entry: reorder(typo_of(entry["core"]))),
    ]
    queries = []
    for kind, make in kinds:
        for entry in rng.shuffle(pool)[:PER_KIND]:
            queries.append({"kind": kind, "query": " ".join(make(entry)), "number": entry["number"], "name": entry["name"]})
    return queries, sum(len(chunk) for chunk in chunks)


def fusion_text(text):
    words = WORD.findall(text)
    kept = [word for word in words if word.upper() not in SUFFIXES] or words
    return " ".join(f"{word.lower()}~1" if len(word) >= FUZZY_MIN_LENGTH else word.lower() for word in kept)


class Server:
    def __init__(self, store):
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            self.port = probe.getsockname()[1]
        environment = {**os.environ, "RELATE_PREVIEW": "hybrid-search", "DO_NOT_TRACK": "1"}
        self.process = subprocess.Popen(["relate", "serve", "--database", str(store), "--http", str(self.port), "--read-only", "--auth", AUTH],
                                        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=environment)
        self.errors = []
        deadline = time.monotonic() + 300
        while True:
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{self.port}/", timeout=5).read()
                break
            except OSError:
                if self.process.poll() is not None or time.monotonic() > deadline:
                    sys.exit("relate serve did not start")
                time.sleep(0.5)

    def run(self, statement, parameters):
        body = json.dumps({"statement": statement, "parameters": parameters}).encode()
        request = urllib.request.Request(f"http://127.0.0.1:{self.port}/db/neo4j/query/v2", data=body,
                                         headers={"Content-Type": "application/json", "Authorization": "Basic " + b64encode(AUTH.encode()).decode()})
        started = time.perf_counter()
        try:
            with urllib.request.urlopen(request, timeout=600) as response:
                answer = json.loads(response.read())
        except urllib.error.HTTPError as error:
            message = json.loads(error.read())["errors"][0]["message"]
            self.errors.append(message)
            return [], (time.perf_counter() - started) * 1000
        elapsed = (time.perf_counter() - started) * 1000
        fields = answer["data"]["fields"]
        return [dict(zip(fields, values)) for values in answer["data"]["values"]], elapsed

    def stop(self):
        self.process.terminate()
        self.process.wait(timeout=60)


def current_fulltext(server, text):
    total = 0.0
    for query in fulltext_queries(text):
        rows, elapsed = server.run(SEARCH_STATEMENT, {"q": query})
        total += elapsed
        if rows:
            return rows, total
    return [], total


def current_hybrid(server, text):
    queries = hybrid_queries(text)
    if queries is None:
        return [], 0.0
    rows, elapsed = server.run(HYBRID_STATEMENT, queries)
    fused = fuse(rows)[:RESULT_LIMIT]
    if fused:
        return fused, elapsed
    fallback, more = current_fulltext(server, text)
    return fallback, elapsed + more


def vector_only(server, text):
    return server.run(VECTOR_STATEMENT, {"v": trigram_vector(search_key(text))})


def combine(server, text):
    return server.run(COMBINE_STATEMENT, {"q": fusion_text(text), "v": trigram_vector(search_key(text))})


def call_form(server, text):
    return server.run(CALL_FORM_STATEMENT, {"q": fusion_text(text), "v": trigram_vector(search_key(text))})


SYSTEMS = [
    ("current: full-text AND, then OR (scripts/search.py search, queries/search_company.cypher)", current_fulltext),
    ("current: three full-text lists fused in Python (scripts/search.py hybrid_search, queries/search_company_hybrid.cypher)", current_hybrid),
    ("new: vector only, trigram vector index company_name_vec", vector_only),
    ("new: SEARCH ... COMBINE (full-text fuzzy, vector) USING WRRF (preview hybrid-search)", combine),
    ("new: the same fusion in the stable CALL { ... UNION ALL ... } form", call_form),
]


def percent(count, total):
    return f"{100 * count / total:.1f}%"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--database", type=Path, default=ROOT / "data" / "work" / "hybrid.rl")
    parser.add_argument("--output", type=Path, default=ROOT / "results" / "hybrid_search_eval.txt")
    parser.add_argument("--limit", type=int, default=0)
    args = parser.parse_args()
    queries, row_count = eval_queries()
    if args.limit:
        queries = queries[:: max(1, len(queries) // args.limit)][:args.limit]
    server = Server(args.database)
    results = {}
    errors = {}
    try:
        warm = queries[0]["query"]
        for _, run in SYSTEMS:
            run(server, warm)
        for label, run in SYSTEMS:
            outcome = []
            for item in queries:
                before = len(server.errors)
                rows, elapsed = run(server, item["query"])
                if len(server.errors) > before:
                    errors.setdefault(label, []).append((item["query"], server.errors[-1]))
                numbers = [row["number"] for row in rows]
                rank = numbers.index(item["number"]) + 1 if item["number"] in numbers else 0
                outcome.append((item, rank, elapsed, numbers[:RESULT_LIMIT]))
            results[label] = outcome
    finally:
        server.stop()
    command = f"python3 scripts/hybrid_search_eval.py --database {os.path.relpath(args.database, ROOT)}" + (f" --limit {args.limit}" if args.limit else "")
    lines = [
        f"command: {command}",
        "Relate by Neo4j Hackathon: LinkMap. Company name search on Relate: current full-text paths against vector and WRRF fusion",
        f"queries: {len(queries)}, regenerated in Python from scripts/name_search_eval.mjs (seed {SEED}, {PER_KIND} per kind) over web/public/names ({row_count:,} named companies); a hit means the row has the source company number",
        f"store: {os.path.relpath(args.database, ROOT)} (linkmap.rl plus name_vec on every named company and the vector index, built by scripts/hybrid_search_build.py), opened by relate serve --read-only with RELATE_PREVIEW=hybrid-search",
        f"fusion settings fixed before the run: full-text gets each word in lower case (so AND, OR and NOT in a name stay words) with LIMITED, LTD, LLP and PLC dropped, ~1 on words of {FUZZY_MIN_LENGTH} or more letters; vector gets the trigram vector of the same words; each source LIMIT {SOURCE_LIMIT}, weight 1, constant {RRF_CONSTANT}, LIMIT {RESULT_LIMIT}",
        "generator check: the one miss listed in results/name_search_eval.txt, 'JEWRL UK LIMITED' wanting 10010600, is " + ("query 1 here" if queries and queries[0]["number"] == "10010600" and queries[0]["query"] == "JEWRL UK LIMITED" else "NOT query 1 here"),
        "time is the wall time of the HTTP request (Query API v2) to a warm server, summed when a path runs a fallback statement",
        "",
    ]
    kinds = list(dict.fromkeys(item["kind"] for item in queries))
    for label, outcome in results.items():
        at1 = sum(1 for _, rank, _, _ in outcome if rank == 1)
        at5 = sum(1 for _, rank, _, _ in outcome if 1 <= rank <= 5)
        times = [elapsed for _, _, elapsed, _ in outcome]
        lines.append(label)
        lines.append(f"  top-1 {percent(at1, len(outcome))} ({at1}/{len(outcome)}), top-5 {percent(at5, len(outcome))} ({at5}/{len(outcome)})")
        for kind in kinds:
            subset = [rank for item, rank, _, _ in outcome if item["kind"] == kind]
            lines.append(f"  {kind:<28} top-1 {percent(sum(r == 1 for r in subset), len(subset)):>6}  top-5 {percent(sum(1 <= r <= 5 for r in subset), len(subset)):>6}")
        if errors.get(label):
            lines.append(f"  statements refused by Relate: {len(errors[label])}, first: {errors[label][0][0]!r}: {errors[label][0][1][:110]}")
        lines.append(f"  time: median {statistics.median(times):.0f} ms, p95 {sorted(times)[int(len(times) * 0.95) - 1]:.0f} ms, max {max(times):.0f} ms")
    combine_label, call_label = SYSTEMS[3][0], SYSTEMS[4][0]
    same = sum(1 for (_, _, _, a), (_, _, _, b) in zip(results[combine_label], results[call_label]) if a == b)
    lines += ["", f"COMBINE and CALL form return the same top {RESULT_LIMIT} numbers in the same order for {same} of {len(queries)} queries"]
    for label, outcome in results.items():
        misses = [(item, rank) for item, rank, _, _ in outcome if rank != 1]
        lines.append("")
        lines.append(f"misses at rank 1, {label.split(' (')[0]}: {len(misses)}")
        for item, rank in misses[:12]:
            lines.append(f"  [{item['kind']}] {item['query']!r} wanted {item['number']} {item['name']}, rank {rank or 'not in top 10'}")
    args.output.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
