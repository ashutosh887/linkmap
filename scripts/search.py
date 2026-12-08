import argparse
import json
import re
import subprocess
import sys
import time
from pathlib import Path
import os

os.environ.setdefault("RELATE_MAX_ROWS", "0")

ROOT = Path(__file__).resolve().parent.parent
RELATE = Path(os.environ.get("RELATE", str(Path.home() / ".local" / "bin" / "relate")))
SEARCH_STATEMENT = (ROOT / "queries" / "search_company.cypher").read_text().strip()
HYBRID_STATEMENT = (ROOT / "queries" / "search_company_hybrid.cypher").read_text().strip()
SUFFIX_WORDS = {"LIMITED", "LTD", "LLP", "PLC"}
RRF_K = 60
FUZZY_MIN_LENGTH = 5
LIST_ORDER = ("exact", "prefix", "fuzzy")
NUMBER_PATTERN = re.compile(r"^[A-Za-z]{0,2}\d{1,8}$")


def words(text):
    return re.findall(r"[^\W_]+", text, re.UNICODE)


def fulltext_queries(text):
    terms = words(text)
    if not terms:
        return []
    queries = [" AND ".join(terms)]
    if len(terms) > 1:
        queries.append(" OR ".join(terms))
    return queries


def hybrid_queries(text):
    terms = words(text)
    kept = [term for term in terms if term.upper() not in SUFFIX_WORDS] or terms
    if not kept:
        return None
    fuzzy_at = max(range(len(kept)), key=lambda at: len(kept[at]))
    fuzzy_terms = [term + "~1" if at == fuzzy_at and len(term) >= FUZZY_MIN_LENGTH else term for at, term in enumerate(kept)]
    return {
        "exact": " AND ".join(kept),
        "prefix": " AND ".join(term + "*" for term in kept),
        "fuzzy": " AND ".join(fuzzy_terms),
    }


def fuse(rows):
    lists = {}
    for row in rows:
        lists.setdefault(row["list"], []).append(row)
    fused = {}
    for name in LIST_ORDER:
        ranked = sorted(lists.get(name, []), key=lambda row: (-row["score"], row["number"]))
        for position, row in enumerate(ranked, 1):
            entry = fused.setdefault(row["number"], {"number": row["number"], "name": row["name"], "status": row["status"], "score": 0.0, "lists": []})
            entry["score"] += 1 / (RRF_K + position)
            entry["lists"].append(name)
    return sorted(fused.values(), key=lambda row: (-row["score"], row["number"]))


def run_relate(database, statement, number_of_rows_param=None, read_only=True, params=None):
    command = [str(RELATE), "--database", str(database), "--mode", "envelope", "--timings"]
    if read_only:
        command.append("--read-only")
    if number_of_rows_param is not None:
        command += ["--param", f"q={json.dumps(number_of_rows_param)}"]
    for key, value in (params or {}).items():
        command += ["--param", f"{key}={json.dumps(value)}"]
    command += ["-c", statement]
    completed = subprocess.run(command, capture_output=True, text=True)
    if completed.returncode != 0:
        raise RuntimeError(completed.stdout + completed.stderr)
    return json.loads(completed.stdout.splitlines()[0])


def hybrid_search(database, text):
    queries = hybrid_queries(text)
    if queries is None:
        return [], 0.0, None
    envelope = run_relate(database, HYBRID_STATEMENT, params=queries)
    rows = fuse(envelope["rows"])[:10]
    if not rows:
        fallback_rows, fallback_ms, fallback_query = search(database, text)
        return fallback_rows, envelope["timings"]["elapsed_ms"] + fallback_ms, fallback_query
    label = "hybrid RRF: " + " | ".join(f"{name}={queries[name]!r}" for name in LIST_ORDER)
    return rows, envelope["timings"]["elapsed_ms"], label


def search(database, text):
    elapsed = 0.0
    for query in fulltext_queries(text):
        envelope = run_relate(database, SEARCH_STATEMENT, query)
        elapsed += envelope["timings"]["elapsed_ms"]
        if envelope["rows"]:
            return envelope["rows"], elapsed, query
    return [], elapsed, None


def normalise_number(text):
    compact = text.strip().upper().replace(" ", "")
    return compact.zfill(8) if compact.isdigit() else compact


def choose(rows, pick):
    if pick is not None:
        return rows[pick - 1]["number"]
    if not sys.stdin.isatty():
        return None
    answer = input("Row to open (1-%d, blank to stop): " % len(rows)).strip()
    return rows[int(answer) - 1]["number"] if answer.isdigit() and 1 <= int(answer) <= len(rows) else None


def hand_off(number, database, depth, memo_format):
    command = [sys.executable, str(ROOT / "scripts" / "memo.py"), number, "--database", str(database),
               "--depth", str(depth), "--format", memo_format]
    return subprocess.run(command).returncode


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("name")
    parser.add_argument("--database", default=str(ROOT / "linkmap.rl"))
    parser.add_argument("--pick", type=int)
    parser.add_argument("--depth", type=int, default=4)
    parser.add_argument("--mode", choices=["hybrid", "fulltext"], default="hybrid")
    parser.add_argument("--format", choices=["text", "json"], default="text")
    args = parser.parse_args()
    if NUMBER_PATTERN.match(args.name.strip()):
        return hand_off(normalise_number(args.name), args.database, args.depth, args.format)
    try:
        rows, elapsed, query = hybrid_search(args.database, args.name) if args.mode == "hybrid" else search(args.database, args.name)
    except RuntimeError as error:
        print(f"Search failed. The store needs the index from scripts/create_indexes.cypher.\n{error}", file=sys.stderr)
        return 2
    if not rows:
        print("No match.")
        return 1
    print(f"full-text {query}, {elapsed:.0f} ms" if args.mode == "hybrid" else f"full-text query {query!r}, {elapsed:.0f} ms")
    for position, row in enumerate(rows, 1):
        print(f"{position:>2}  {row['number']:<10} {row['name']}  [{row['status'] or 'unknown'}]  score {row['score']:.2f}")
    number = choose(rows, args.pick)
    if number is None:
        return 0
    return hand_off(number, args.database, args.depth, args.format)


if __name__ == "__main__":
    sys.exit(main())
