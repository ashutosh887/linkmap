import argparse
import base64
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RELATE = shutil.which("relate") or str(Path.home() / ".local" / "bin" / "relate")
WORK = ROOT / "data" / "work" / "aura"
DEFAULT_ENV = ROOT / "data" / "work" / "aura.env"
MERGE_KEYS = {"Company": "id", "Person": "id", "Sanctioned": "id", "UKDesignated": "id", "EUDesignated": "id",
              "Flag": "id", "ListedName": "id", "LegalEntity": "lei", "UNDesignated": "id"}
REL_KEY = "push_key"
VECTOR_PROPERTIES = ["name_vec", "vec"]



def without_home(text):
    root = str(Path(__file__).resolve().parents[2])
    return text.replace(root + "/", "").replace(str(Path.home()), "~")

def load_credentials(env_file):
    creds = {}
    if env_file and Path(env_file).exists():
        for line in Path(env_file).read_text().splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                key, value = line.split("=", 1)
                creds[key.strip()] = value.strip().strip('"').strip("'")
    for key in ("NEO4J_URI", "NEO4J_USERNAME", "NEO4J_USER", "NEO4J_PASSWORD", "NEO4J_DATABASE"):
        if key in os.environ and key not in creds:
            creds[key] = os.environ[key]
    if "NEO4J_USERNAME" not in creds and "NEO4J_USER" in creds:
        creds["NEO4J_USERNAME"] = creds["NEO4J_USER"]
    missing = [k for k in ("NEO4J_URI", "NEO4J_USERNAME", "NEO4J_PASSWORD") if not creds.get(k)]
    if missing:
        raise SystemExit(f"missing {', '.join(missing)}: set them in the environment or in {env_file}")
    creds.setdefault("NEO4J_DATABASE", "neo4j")
    return creds


def query_api_origin(uri):
    parts = urllib.parse.urlsplit(uri)
    host = parts.hostname
    if parts.scheme in ("http", "https"):
        return f"{parts.scheme}://{host}" + (f":{parts.port}" if parts.port else "")
    if parts.scheme in ("neo4j", "bolt"):
        if parts.port not in (None, 7687):
            raise SystemExit("a bolt or neo4j URI on a port other than 7687 has no Query API mapping; use an http(s) NEO4J_URI")
        return f"http://{host}:7474"
    if parts.scheme in ("neo4j+s", "neo4j+ssc", "bolt+s", "bolt+ssc"):
        return f"https://{host}"
    raise SystemExit("unsupported NEO4J_URI scheme")


def decode_typed(value):
    if not isinstance(value, dict) or "$type" not in value:
        return value
    kind, raw = value["$type"], value.get("_value")
    if kind == "Null":
        return None
    if kind == "Integer":
        return int(raw)
    if kind == "Float":
        return float(raw)
    if kind in ("String", "Boolean"):
        return raw
    if kind == "List":
        return [decode_typed(v) for v in raw]
    if kind == "Map":
        return {k: decode_typed(v) for k, v in raw.items()}
    if kind == "Node":
        return {"kind": "node", "labels": raw.get("_labels", []), "properties": {k: decode_typed(v) for k, v in raw.get("_properties", {}).items()}}
    if kind == "Relationship":
        return {"kind": "relationship", "type": raw.get("_type"), "properties": {k: decode_typed(v) for k, v in raw.get("_properties", {}).items()}}
    if kind == "Path":
        return [decode_typed(v) for v in raw]
    return raw


def query(creds, statement, parameters=None, timeout=600):
    origin = query_api_origin(creds["NEO4J_URI"])
    url = f"{origin}/db/{creds['NEO4J_DATABASE']}/query/v2"
    body = json.dumps({"statement": statement, "parameters": parameters or {}}).encode()
    token = base64.b64encode(f"{creds['NEO4J_USERNAME']}:{creds['NEO4J_PASSWORD']}".encode()).decode()
    request = urllib.request.Request(url, data=body, method="POST", headers={
        "Content-Type": "application/json", "Accept": "application/vnd.neo4j.query", "Authorization": f"Basic {token}"})
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            payload = json.loads(response.read())
    except urllib.error.HTTPError as error:
        payload = json.loads(error.read() or b"{}")
    if payload.get("errors"):
        return {"error": "; ".join(f"{e.get('code')}: {e.get('message')}" for e in payload["errors"])[:600]}
    data = payload.get("data", {})
    fields = data.get("fields", [])
    return {"columns": fields, "rows": [dict(zip(fields, [decode_typed(v) for v in row])) for row in data.get("values", [])]}


def env_file_for(creds, work):
    path = work / "push.env"
    path.write_text("".join(f"{k}={creds[k]}\n" for k in ("NEO4J_URI", "NEO4J_USERNAME", "NEO4J_PASSWORD", "NEO4J_DATABASE")))
    os.chmod(path, 0o600)
    return path


def relate_rows(store, statement):
    done = subprocess.run([RELATE, "--database", str(store), "--read-only", "--mode", "jsonl", "--expression-memory-limit", "none", "-c", statement], capture_output=True, text=True)
    if done.returncode != 0:
        raise RuntimeError(done.stderr[-800:])
    return [json.loads(line) for line in done.stdout.splitlines() if line.startswith("{")]


def prepare_source(source, copy, drop_vectors, types, note, batch=200000):
    started = time.time()
    shutil.copyfile(source, copy)
    script = []
    if drop_vectors:
        script += [f"MATCH (n) WHERE n.{p} IS NOT NULL REMOVE n.{p}" for p in VECTOR_PROPERTIES]
    for rel_type, count in types.items():
        script += [f"MATCH ()-[r:`{rel_type}`]->() WHERE r.{REL_KEY} IS NULL WITH r LIMIT {batch} SET r.{REL_KEY} = elementId(r)"] * (count // batch + 1)
    done = subprocess.run([RELATE, "--database", str(copy), "--mode", "jsonl", "--expression-memory-limit", "none", "-c", "; ".join(script)], capture_output=True, text=True)
    if done.returncode != 0:
        raise RuntimeError(done.stderr[-800:])
    note(f"source copy {copy.relative_to(ROOT)}: {'vector properties removed, ' if drop_vectors else ''}every relationship given {REL_KEY} = elementId(r) so parallel relationships of one type survive the keyed merge ({time.time() - started:.1f} s)")


def push(env_file, copy, rel_types, batch_size, dry_run):
    args = [RELATE, "push", "--to", str(env_file), "--database", str(copy), "--batch-size", str(batch_size), "--json"]
    for label, prop in MERGE_KEYS.items():
        args += ["--merge-key", f"{label}:{prop}"]
    for rel_type in rel_types:
        args += ["--rel-key", f"{rel_type}:{REL_KEY}"]
    if dry_run:
        args.append("--dry-run")
    started = time.time()
    done = subprocess.run(args, capture_output=True, text=True)
    elapsed = time.time() - started
    if done.returncode != 0:
        raise RuntimeError(f"relate push exit {done.returncode}: {done.stderr[-1500:]}")
    lines = [line for line in done.stdout.splitlines() if line.startswith("{")]
    return json.loads(lines[-1]), elapsed


def entity_table(report):
    rows = []
    for e in report["entities"]:
        skipped = e.get("skipped") or {}
        rows.append(f"    {e['kind']:12} {e['entity']:14} total {e['total']:>9}  created {e['created']:>9}  updated {e['updated']:>9}  skipped {sum(skipped.values()) if isinstance(skipped, dict) else skipped:>6}  batches {e.get('batches')}")
    return rows


def main():
    parser = argparse.ArgumentParser(description="Push the whole LinkMap store to a Neo4j or Aura database: constraints first, a dry run, the push, then a second push that must create nothing.")
    parser.add_argument("--env", default=os.environ.get("AURA_ENV", str(DEFAULT_ENV)), help="credentials file (NEO4J_URI, NEO4J_USERNAME, NEO4J_PASSWORD, NEO4J_DATABASE); the environment fills in what it lacks")
    parser.add_argument("--source", default=str(ROOT / "linkmap.rl"))
    parser.add_argument("--drop-vectors", action="store_true", help="remove name_vec and ListedName.vec on the copy (Neo4j Community stores no VECTOR properties)")
    parser.add_argument("--batch-size", type=int, default=5000)
    parser.add_argument("--dry-run-only", action="store_true")
    parser.add_argument("--report", help="write the lines printed here to this file too")
    args = parser.parse_args()
    lines = []

    def note(text=""):
        lines.append(text)
        print(text, flush=True)

    creds = load_credentials(args.env)
    WORK.mkdir(parents=True, exist_ok=True)
    work = Path(tempfile.mkdtemp(prefix="push-", dir=WORK))
    copy = WORK / "source.rl"
    try:
        env_file = env_file_for(creds, work)
        note(f"command: {' '.join(['python3', 'scripts/bolt/aura_push.py'] + sys.argv[1:])}")
        note(subprocess.run([RELATE, "--version"], capture_output=True, text=True).stdout.splitlines()[0])
        note(f"target: Query API at {query_api_origin(creds['NEO4J_URI'])}, database {creds['NEO4J_DATABASE']} (credentials not printed)")
        source = Path(args.source)
        note(f"source: {source.relative_to(ROOT) if source.is_relative_to(ROOT) else source}, {source.stat().st_size:,} bytes on disk")
        labels = {r["l"]: r["n"] for r in relate_rows(source, "MATCH (n) RETURN labels(n)[0] AS l, count(*) AS n")}
        types = {r["t"]: r["n"] for r in relate_rows(source, "MATCH ()-[r]->() RETURN type(r) AS t, count(*) AS n")}
        note(f"source counts: {sum(labels.values()):,} nodes, {sum(types.values()):,} relationships")
        prepare_source(source, copy, args.drop_vectors, types, note)

        started = time.time()
        for label in labels:
            prop = MERGE_KEYS[label]
            res = query(creds, f"CREATE CONSTRAINT {label.lower()}_{prop} IF NOT EXISTS FOR (n:`{label}`) REQUIRE n.`{prop}` IS UNIQUE")
            if res.get("error"):
                raise RuntimeError(res["error"])
        note(f"constraints first: {len(labels)} unique constraints ({', '.join(f'{l}.{MERGE_KEYS[l]}' for l in labels)}) in {time.time() - started:.1f} s")
        note()

        dry, dry_s = push(env_file, copy, types, args.batch_size, dry_run=True)
        note(f"dry run ({dry_s:.1f} s, nothing sent): {sum(e['total'] for e in dry['entities']):,} rows in {len(dry['entities'])} entities, batch size {args.batch_size}")
        for row in entity_table(dry):
            note(row)
        if args.dry_run_only:
            return lines
        note()
        first, first_s = push(env_file, copy, types, args.batch_size, dry_run=False)
        note(f"push ({first_s:.1f} s wall, {first['elapsedMs'] / 1000:.1f} s sending): {first['statementsSent']} statements, {first['rowsSent']:,} rows, {first['bytesSent']:,} bytes")
        for row in entity_table(first):
            note(row)
        note(f"  created in total: {sum(e['created'] for e in first['entities']):,}")
        note()
        second, second_s = push(env_file, copy, types, args.batch_size, dry_run=False)
        created_again = sum(e["created"] for e in second["entities"])
        note(f"second push of the same store ({second_s:.1f} s wall): {second['rowsSent']:,} rows, created {created_again} (every row merged on its key), updated {sum(e['updated'] for e in second['entities']):,}")
        note()
        remote_labels = {r["l"]: r["n"] for r in query(creds, "MATCH (n) RETURN labels(n)[0] AS l, count(*) AS n")["rows"]}
        remote_types = {r["t"]: r["n"] for r in query(creds, "MATCH ()-[r]->() RETURN type(r) AS t, count(*) AS n")["rows"]}
        note("counts           source     remote")
        for label in sorted(set(labels) | set(remote_labels)):
            note(f"  node {label:14} {labels.get(label, 0):>9} {remote_labels.get(label, 0):>10}")
        for rel_type in sorted(set(types) | set(remote_types)):
            note(f"  rel  {rel_type:14} {types.get(rel_type, 0):>9} {remote_types.get(rel_type, 0):>10}")
        note(f"counts match: {labels == remote_labels and types == remote_types}; second push created 0: {created_again == 0}")
    finally:
        shutil.rmtree(work, ignore_errors=True)
        if args.report:
            Path(args.report).write_text(without_home("\n".join(lines) + "\n"))
    return lines


if __name__ == "__main__":
    main()
