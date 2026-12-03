import argparse
import json
import os
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
from base64 import b64encode
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")

ROOT = Path(__file__).resolve().parent.parent
AUTH = "linkmap:readonly-check"
NUMBER = "02873779"
MEMO = ROOT / "queries" / "ofac_50.cypher"
ENV = {**os.environ, "DO_NOT_TRACK": "1"}


def request(port, method, path, body=None, auth=True, accept="application/json"):
    headers = {"Accept": accept}
    if body is not None:
        headers["Content-Type"] = "application/json"
    if auth:
        headers["Authorization"] = "Basic " + b64encode(AUTH.encode()).decode()
    data = json.dumps(body).encode() if body is not None else None
    started = time.perf_counter()
    try:
        with urllib.request.urlopen(urllib.request.Request(f"http://127.0.0.1:{port}{path}", data=data, headers=headers, method=method), timeout=600) as response:
            status, content_type, payload = response.status, response.headers.get("Content-Type"), response.read()
    except urllib.error.HTTPError as error:
        status, content_type, payload = error.code, error.headers.get("Content-Type"), error.read()
    return status, content_type, json.loads(payload or b"{}"), (time.perf_counter() - started) * 1000


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--database", type=Path, default=ROOT / "linkmap.rl")
    parser.add_argument("--output", type=Path, default=ROOT / "results" / "relate_http_check.txt")
    args = parser.parse_args()
    statement = MEMO.read_text()
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    command = ["relate", "serve", "--database", str(args.database), "--read-only", "--http", str(port), "--auth", AUTH]
    started = time.monotonic()
    server = subprocess.Popen(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=ENV)
    checks = []
    lines = [
        "command: python3 scripts/relate_http_check.py",
        "Relate by Neo4j Hackathon: LinkMap. One memo statement over Relate's HTTP Query API (Neo4j Query API v2 shape) on a read-only server",
        f"server: relate serve --database {os.path.relpath(args.database, ROOT)} --read-only --http <port> --auth linkmap:<password>",
        f"statement: queries/ofac_50.cypher, unchanged, parameter number={NUMBER}",
        "",
    ]
    try:
        while True:
            try:
                status, _, discovery, _ = request(port, "GET", "/", auth=False)
                break
            except OSError:
                if server.poll() is not None or time.monotonic() - started > 300:
                    sys.exit("relate serve did not start")
                time.sleep(0.2)
        lines.append(f"ready after {time.monotonic() - started:.1f} s (store load)")
        lines.append(f"GET / (no credential): {status}, discovery keys {sorted(discovery)}, neo4j_version {discovery.get('neo4j_version')!r}")
        status, content_type, answer, ms = request(port, "POST", "/db/neo4j/query/v2", {"statement": statement, "parameters": {"number": NUMBER}})
        rows = [dict(zip(answer["data"]["fields"], values)) for values in answer["data"]["values"]]
        lines.append(f"POST /db/neo4j/query/v2: {status} {content_type}, {ms:.0f} ms wall, response keys {sorted(answer)}")
        lines.append(f"  data.fields: {answer['data']['fields']}")
        lines.append(f"  first row: {json.dumps(rows[0]) if rows else 'none'}")
        lines.append(f"  timings.execute_ms {answer.get('timings', {}).get('execute_ms', 0):.1f}, planCache {answer.get('planCache')!r}, bookmarks {answer.get('bookmarks')}")
        checks.append(("memo statement answered 200 with data.fields and data.values", status == 200 and "fields" in answer["data"] and "values" in answer["data"]))
        status, content_type, typed, _ = request(port, "POST", "/db/neo4j/query/v2", {"statement": statement, "parameters": {"number": NUMBER}}, accept="application/vnd.neo4j.query")
        first = typed["data"]["values"][0][0] if typed.get("data", {}).get("values") else None
        lines.append(f"same request with Accept: application/vnd.neo4j.query: {status} {content_type}, first value {json.dumps(first)}")
        checks.append(("typed values on request", status == 200 and isinstance(first, dict) and "$type" in first))
        status, _, begun, _ = request(port, "POST", "/db/neo4j/query/v2/tx", {"statement": statement, "parameters": {"number": NUMBER}, "accessMode": "READ"})
        transaction = begun.get("transaction", {}).get("id")
        commit_status, _, committed, _ = request(port, "POST", f"/db/neo4j/query/v2/tx/{transaction}/commit", {})
        lines.append(f"POST /db/neo4j/query/v2/tx with accessMode READ: {status}, transaction {transaction!r}, {len(begun.get('data', {}).get('values', []))} row; commit: {commit_status}")
        checks.append(("explicit READ transaction begins with 201 and commits with 200", status == 201 and commit_status == 200))
        status, _, refused, _ = request(port, "POST", "/db/neo4j/query/v2", {"statement": "MATCH (c:Company {number: $number}) SET c.name = 'changed' RETURN c.name", "parameters": {"number": NUMBER}})
        lines.append(f"write on the read-only server: {status}, {json.dumps(refused.get('errors', [{}])[0])[:200]}")
        checks.append(("write refused with 400 42N18", status == 400 and refused.get("errors", [{}])[0].get("code") == "42N18"))
        status, _, unauthorised, ms = request(port, "POST", "/db/neo4j/query/v2", {"statement": "RETURN 1"}, auth=False)
        lines.append(f"no credential: {status}, {json.dumps(unauthorised.get('errors', [{}])[0])} after {ms:.0f} ms")
        checks.append(("no credential refused with 401 42NFF", status == 401))
        status, _, after, _ = request(port, "POST", "/db/neo4j/query/v2", {"statement": "MATCH (c:Company {number: $number}) RETURN c.name AS name", "parameters": {"number": NUMBER}})
        lines.append(f"name after the refused write: {after['data']['values'][0][0]!r}")
    finally:
        server.terminate()
        server.wait(timeout=60)
    auth_token = Path(str(args.database) + ".auth-token")
    cli = subprocess.run(["relate", "--database", str(args.database), "--read-only", "--mode", "envelope", "--param", f"number={json.dumps(NUMBER)}", statement],
                         capture_output=True, text=True, env=ENV)
    cli_rows = json.loads(cli.stdout.splitlines()[0])["rows"]
    same = json.dumps(cli_rows, sort_keys=True) == json.dumps(rows, sort_keys=True)
    lines.append(f"CLI, same statement and parameter (relate --read-only --mode envelope): {len(cli_rows)} row, identical to the HTTP rows: {same}")
    checks.append(("HTTP rows equal CLI rows", same))
    lines.append(f"auth token file left beside the store: {auth_token.exists()}")
    lines.append("")
    lines += [f"{'pass' if ok else 'FAIL'}  {label}" for label, ok in checks]
    lines.append(f"{sum(ok for _, ok in checks)} of {len(checks)} passed")
    args.output.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))
    sys.exit(0 if all(ok for _, ok in checks) else 1)


if __name__ == "__main__":
    main()
