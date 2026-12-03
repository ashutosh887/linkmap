import argparse
import json
import os
import re
import shutil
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
QUERIES = ROOT / "queries"
OPT_IN_TOKENS = {
    "UNDesignated": "the UN list is opt-in (REGIMES=eu,un scripts/expand_store.sh) and its terms keep it out of the committed store",
    "UN_LISTED_AS": "the UN list is opt-in (REGIMES=eu,un scripts/expand_store.sh) and its terms keep it out of the committed store",
}
TOKEN_NAME = re.compile(r"`([^`]+)`")
SERVER_START_SECONDS = 180
EXPLAIN_TIMEOUT_SECONDS = 120
AUTH = "gate:gate"
WRITE_OPERATORS = ("Create", "Merge", "Set", "Remove", "Delete", "DetachDelete", "Foreach", "LoadCSV", "Drop", "Alter")
UNKNOWN_TOKEN_CODES = {
    "Neo.ClientNotification.Statement.UnknownLabelWarning": "unknown label",
    "Neo.ClientNotification.Statement.UnknownRelationshipTypeWarning": "unknown relationship type",
}
UNKNOWN_PROPERTY_CODE = "Neo.ClientNotification.Statement.UnknownPropertyKeyWarning"
SEARCH_INDEX = re.compile(r"\b(FULLTEXT|VECTOR)\s+INDEX\s+`?(\w+)`?", re.IGNORECASE)
PROCEDURE_CALL = re.compile(r"^([\w.]+)\(")
NEGATIVE_CONTROLS = [
    ("write", "MATCH (c:Company {number: $number}) SET c.name = 'x' RETURN c.name AS name", "writes"),
    ("write through a procedure", "CALL db.createLabel('Probe')", "writes"),
    ("syntax error", "MATCH (c:Company RETURN c.name", "does not plan"),
    ("misspelled label", "MATCH (c:Compnay {number: $number}) RETURN c.name AS name", "unknown label"),
    ("misspelled relationship type", "MATCH (c:Company {number: $number})<-[:OWNZ]-(o) RETURN o LIMIT 5", "unknown relationship type"),
    ("missing search index", "MATCH (c:Company) SEARCH c IN (FULLTEXT INDEX company_nme FOR $q LIMIT 5) SCORE AS s RETURN c.number AS number", "missing index"),
]


class Server:
    def __init__(self, relate, store, safe):
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            self.port = probe.getsockname()[1]
        command = [relate, "serve", "--database", str(store), "--http", str(self.port), "--read-only", "--auth", AUTH]
        if safe:
            command.append("--safe")
        self.process = subprocess.Popen(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                        env={**os.environ, "DO_NOT_TRACK": "1"})
        self.url = f"http://127.0.0.1:{self.port}/db/neo4j/query/v2"
        deadline = time.monotonic() + SERVER_START_SECONDS
        while True:
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{self.port}/", timeout=5).read()
                return
            except OSError:
                if self.process.poll() is not None or time.monotonic() > deadline:
                    self.stop()
                    sys.exit(f"relate serve did not start on {store}")
                time.sleep(0.2)

    def post(self, statement):
        body = json.dumps({"statement": statement}).encode()
        headers = {"Content-Type": "application/json", "Authorization": "Basic " + b64encode(AUTH.encode()).decode()}
        request = urllib.request.Request(self.url, data=body, headers=headers)
        try:
            with urllib.request.urlopen(request, timeout=EXPLAIN_TIMEOUT_SECONDS) as response:
                return json.loads(response.read())
        except urllib.error.HTTPError as error:
            return json.loads(error.read())

    def stop(self):
        self.process.terminate()
        self.process.wait(timeout=60)


def operators(plan):
    found = [(plan["operatorType"].split("@")[0], str(plan.get("arguments", {}).get("Details", "")))]
    for child in plan.get("children", []):
        found += operators(child)
    return found


def first_error(answer):
    errors = answer.get("errors") or [{}]
    return (errors[0].get("message") or "no plan returned").replace("\n", " ")


def store_schema(server):
    answer = server.post("SHOW INDEXES YIELD name RETURN collect(name) AS names")
    indexes = set(answer["data"]["values"][0][0])
    answer = server.post("SHOW PROCEDURES YIELD name, mode RETURN name, mode")
    writing = {name for name, mode in answer["data"]["values"] if mode != "READ"}
    return indexes, writing


def judge_plan(server, statement, indexes, writing):
    answer = server.post("EXPLAIN " + statement)
    if "queryPlan" not in answer:
        return {"plans": False, "problems": ["does not plan: " + first_error(answer)[:160]], "writes": [], "opt_in": [], "properties": []}
    writes = []
    for name, details in operators(answer["queryPlan"]):
        if name.startswith(WRITE_OPERATORS):
            writes.append(name)
        if name == "ProcedureCall":
            called = PROCEDURE_CALL.match(details)
            if called and called.group(1) in writing:
                writes.append(f"ProcedureCall {called.group(1)}")
    problems = []
    opt_in = []
    properties = []
    for note in answer.get("notifications", []):
        token = TOKEN_NAME.search(note.get("description", ""))
        token = token.group(1) if token else "?"
        kind = UNKNOWN_TOKEN_CODES.get(note.get("code"))
        if kind and token in OPT_IN_TOKENS:
            opt_in.append(token)
        elif kind:
            problems.append(f"{kind} {token}")
        elif note.get("code") == UNKNOWN_PROPERTY_CODE:
            properties.append(token)
    for _, index in SEARCH_INDEX.findall(statement):
        if index not in indexes:
            problems.append(f"missing index {index}")
    return {"plans": True, "problems": sorted(set(problems)), "writes": sorted(set(writes)),
            "opt_in": sorted(set(opt_in)), "properties": sorted(set(properties))}


def safe_status(server, statement):
    answer = server.post("EXPLAIN " + statement)
    if "queryPlan" in answer:
        return "allowed"
    message = first_error(answer)
    if "SafeModeViolation" in message:
        reason = "unbounded read" if "unbounded read" in message else message.split("safe mode:", 1)[-1].strip()[:60]
        return f"refused ({reason})"
    return "refused (" + message[:60] + ")"


def store_name(path):
    return path.stem.removeprefix("linkmap").lstrip("-") or "main"


def statements():
    found = [(f"queries/{path.name}", path.read_text().strip().rstrip(";")) for path in sorted(QUERIES.glob("*.cypher"))]
    if not found:
        sys.exit("no .cypher files in queries/")
    return found


def run_pass(relate, stores, items, safe):
    results = {}
    schemas = {}
    for store_name, store in stores.items():
        server = Server(relate, store, safe)
        try:
            if not safe:
                schemas[store_name] = store_schema(server)
            for label, statement in items:
                if safe:
                    results[(label, store_name)] = safe_status(server, statement)
                else:
                    indexes, writing = schemas[store_name]
                    results[(label, store_name)] = judge_plan(server, statement, indexes, writing)
        finally:
            server.stop()
    return results


def verdict(label, store_names, plain):
    per_store = [plain[(label, name)] for name in store_names]
    writes = sorted({op for result in per_store for op in result["writes"]})
    clean = [name for name in store_names if plain[(label, name)]["plans"] and not plain[(label, name)]["problems"]]
    failures = ["writes: " + ", ".join(writes)] if writes else []
    if not clean:
        best = min(per_store, key=lambda result: (not result["plans"], len(result["problems"])))
        failures += best["problems"] or ["does not plan"]
    return clean, failures


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--fixture", type=Path, help="directory written by scripts/relate_fixture.sh")
    parser.add_argument("--output", type=Path, default=ROOT / "results" / "explain_gate.txt")
    args = parser.parse_args()
    relate = shutil.which(os.environ.get("RELATE", "relate"))
    if relate is None:
        sys.exit("relate is not on PATH")
    if args.fixture:
        stores = {path.stem: path for path in sorted(args.fixture.glob("*.rl"))}
    else:
        stores = {store_name(path): path for path in sorted(ROOT.glob("linkmap*.rl"))}
    if not stores:
        sys.exit("no store found")
    version = subprocess.run([relate, "--version"], capture_output=True, text=True).stdout.splitlines()[0]
    items = statements()
    controls = [(f"control: {label}", statement) for label, statement, _ in NEGATIVE_CONTROLS]
    started = time.monotonic()
    plain = run_pass(relate, stores, items + controls, safe=False)
    safe = run_pass(relate, stores, items, safe=True)
    seconds = time.monotonic() - started
    command = (f"bash scripts/relate_fixture.sh {args.fixture} && python3 scripts/explain_gate.py --fixture {args.fixture}" if args.fixture else "python3 scripts/explain_gate.py")
    lines = [
        f"command: {command}",
        "Relate by Neo4j Hackathon: LinkMap. EXPLAIN gate",
        f"{version}; every statement is planned with EXPLAIN on relate serve --read-only, once plain and once with --safe; nothing is executed",
        "stores: " + ", ".join(f"{name}={path.relative_to(ROOT) if ROOT in path.parents else path}" for name, path in stores.items()),
        "a statement passes when it plans on at least one store with no unknown label or relationship type and every SEARCH index present there (its home store), and no plan on any store holds a write operator or a writing procedure",
        "unknown labels in the opt-in UN list are noted, not failed: " + OPT_IN_TOKENS["UNDesignated"],
        "unknown-property warnings are noted, not failed: Relate 1.5.0 also raises them for keys of computed maps and for duration fields such as .days (planning/RELATE-ISSUES.md)",
        "--safe is reported, not enforced: safe mode refuses a MATCH read without LIMIT, and the keyed memo statements carry no LIMIT",
        "",
    ]
    passed = 0
    safe_allowed = 0
    opt_in_total = 0
    property_warned = 0
    for label, _ in items:
        clean, failures = verdict(label, stores, plain)
        home = clean[0] if clean else None
        safe_text = safe[(label, home)] if home else "n/a"
        safe_allowed += safe_text == "allowed"
        ok = not failures
        passed += ok
        notes = []
        if home:
            opt_in = plain[(label, home)]["opt_in"]
            properties = plain[(label, home)]["properties"]
            if opt_in:
                opt_in_total += 1
                notes.append("opt-in labels " + ",".join(opt_in))
            if properties:
                property_warned += 1
                notes.append("unknown-property warning on " + ",".join(properties))
        lines.append(f"{'pass' if ok else 'FAIL'}  {label}  home: {','.join(clean) or 'none'}  --safe: {safe_text}"
                     + (f"  {'; '.join(failures)}" if failures else "") + (f"  ({'; '.join(notes)})" if notes else ""))
    lines.append("")
    rejected = 0
    for (label, statement), (_, _, expected) in zip(controls, NEGATIVE_CONTROLS):
        clean, failures = verdict(label, stores, plain)
        caught = any(failure.startswith(expected) for failure in failures)
        rejected += caught
        lines.append(f"{'rejected' if caught else 'MISSED'}  {label}  {failures[0][:140] if failures else 'passed the gate'}")
    lines += [
        "",
        f"statements: {passed} of {len(items)} passed",
        f"--safe allows {safe_allowed} of {len(items)} as written",
        f"noted: {opt_in_total} use the opt-in UN labels, {property_warned} draw an unknown-property warning",
        f"negative controls: {rejected} of {len(controls)} rejected",
        f"seconds: {seconds:.1f}",
    ]
    args.output.parent.mkdir(exist_ok=True)
    args.output.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))
    sys.exit(0 if passed == len(items) and rejected == len(controls) else 1)


if __name__ == "__main__":
    main()
