import argparse
import json
import os
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "scripts" / "bolt"))
import re

import aura_push
import diff_lib
import memo

ELEMENT_ID = re.compile(r"^\d+:[^:]*[A-Za-z-][^:]*:[A-Za-z]*\d+$")

EXAMPLES = ["07387595", "02873779", "01544410", "00238937", "16268871", "01573317"]
DEPTH = 4



def without_home(text):
    root = str(Path(__file__).resolve().parents[2])
    return text.replace(root + "/", "").replace(str(Path.home()), "~")

def memo_statements():
    names = memo.QUERY_NAMES + memo.SCREENING_QUERY_NAMES
    texts = [memo.load_query(n, DEPTH) for n in memo.QUERY_NAMES]
    texts += [(memo.QUERY_DIR / f"{n}.cypher").read_text().strip() for n in memo.SCREENING_QUERY_NAMES]
    names.append("ownership_loops")
    texts.append(memo.LOOPS_QUERY.read_text().strip())
    return list(zip(names, texts))


def without_element_ids(value):
    if isinstance(value, str) and ELEMENT_ID.match(value):
        return "<elementId>"
    if isinstance(value, list):
        return [without_element_ids(v) for v in value]
    return value


def canonical_rows(result, statement):
    rows = [[diff_lib.canonical(without_element_ids(row.get(c))) for c in result["columns"]] for row in result["rows"]]
    if not diff_lib.has_order_by(statement):
        rows.sort(key=diff_lib.sort_key)
    return rows


def main():
    parser = argparse.ArgumentParser(description="Run the memo statements against a Neo4j or Aura database and diff them with the Relate CLI on linkmap.rl.")
    parser.add_argument("--env", default=os.environ.get("AURA_ENV", str(aura_push.DEFAULT_ENV)))
    parser.add_argument("--database", default=str(ROOT / "linkmap.rl"))
    parser.add_argument("--numbers", nargs="*", default=EXAMPLES)
    parser.add_argument("--report")
    args = parser.parse_args()
    creds = aura_push.load_credentials(args.env)
    statements = memo_statements()
    lines = []

    def note(text=""):
        lines.append(text)
        print(text, flush=True)

    note(f"command: {' '.join(['python3', 'scripts/bolt/aura_check.py'] + sys.argv[1:])}")
    note(f"target: Query API at {aura_push.query_api_origin(creds['NEO4J_URI'])} (credentials not printed); local: Relate CLI on {Path(args.database).name}, read-only, every row (--max-rows 0); element ids compared as <elementId>, since each engine mints its own")
    note(f"statements: the {len(statements)} memo statements of scripts/memo.py at depth {DEPTH} ({', '.join(n for n, _ in statements)})")
    total_local, _ = memo.edge_count(args.database)
    total_remote = aura_push.query(creds, memo.EDGE_COUNT_STATEMENT)["rows"][0]["n"]
    note(f"$total (OWNS and CONTROLS edges): local {total_local}, remote {total_remote}")
    same = differ = 0
    for number in args.numbers:
        started = time.time()
        local = [diff_lib.cli_run(Path(args.database), t, {"number": number, "total": total_local}, timeout=300) for _, t in statements]
        local_s = time.time() - started
        started = time.time()
        remote = [aura_push.query(creds, t, {"number": number, "total": total_remote}) for _, t in statements]
        remote_s = time.time() - started
        diffs = []
        for (name, text), env, rem in zip(statements, local, remote):
            if env.get("error") or rem.get("error"):
                if env.get("error") and rem.get("error"):
                    same += 1
                    diffs.append(f"{name}: both error (counted identical): local {env['error'][:160]} | remote {rem['error'][:160]}")
                    continue
                differ += 1
                diffs.append(f"{name}: local {('error ' + env['error'][:200]) if env.get('error') else str(len(env['rows'])) + ' rows'} vs remote {('error ' + rem['error'][:200]) if rem.get('error') else str(len(rem['rows'])) + ' rows'}")
                continue
            a = canonical_rows({"columns": env["columns"], "rows": env["rows"]}, text)
            b = canonical_rows(rem, text)
            if diff_lib.close(a, b):
                same += 1
            elif diff_lib.close(sorted(a, key=diff_lib.sort_key), sorted(b, key=diff_lib.sort_key)):
                same += 1
                diffs.append(f"{name}: same {len(a)} rows (counted identical); rows tied on the ORDER BY keys come back in another order")
            else:
                differ += 1
                diffs.append(f"{name}: local {json.dumps(a, default=str)[:300]} vs remote {json.dumps(b, default=str)[:300]}")
        note(f"{number}: {sum(1 for d in diffs if 'counted identical' in d) + len(statements) - len(diffs)} of {len(statements)} statements identical (local {local_s:.1f} s with store load, remote {remote_s:.1f} s)")
        for d in diffs:
            note("  " + d)
    note(f"total: {same} identical, {differ} different, over {len(args.numbers)} companies")
    if args.report:
        Path(args.report).write_text(without_home("\n".join(lines) + "\n"))
    return lines


if __name__ == "__main__":
    main()
