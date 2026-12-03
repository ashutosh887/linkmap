import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from base64 import b64encode
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")

sys.path.insert(0, str(Path(__file__).resolve().parent))
from agent_pack_check import RECIPE, SKILL

ROOT = Path(__file__).resolve().parent.parent
REPORT = ROOT / "results" / "cypher_gate.txt"
STORE = ROOT / "linkmap.rl"
EXPLAIN_TIMEOUT_SECONDS = 120
SERVER_START_SECONDS = 120
SAFE_PROBE_LIMIT = 200
WRITE_OPERATOR_PREFIXES = ("Create", "Merge", "Delete", "DetachDelete", "Set", "Remove", "Foreach", "Drop", "Alter", "LoadCsv")
WRITE_KEYWORDS = re.compile(r"\b(CREATE|MERGE|DELETE|SET|REMOVE|DROP|FOREACH|LOAD\s+CSV)\b", re.IGNORECASE)
STRING_LITERAL = re.compile(r"'(?:[^'\\]|\\.)*'|\"(?:[^\"\\]|\\.)*\"")
LINE_COMMENT = re.compile(r"//[^\n]*")
LIMIT_CLAUSE = re.compile(r"\bLIMIT\s+(\d+|\$\w+)", re.IGNORECASE)
KEYED_PARAMETER = re.compile(r"\(\s*\w*(?:\s*:\s*\w+)+\s*\{[^{}]*:\s*\$\w+[^{}]*\}")
PARAMETER = re.compile(r"\$(\w+)")
NUMERIC_PARAMETERS = {"window": 30}
NEGATIVE_CONTROLS = [
    ("write", "MATCH (c:Company {number: '00186222'}) SET c.name = 'x' RETURN c.name AS name LIMIT 1", "writes"),
    ("syntax error", "MATCH (c:Company RETURN c.name", "does not parse"),
    ("unbounded read", "MATCH (c:Company) RETURN c.name AS name", "whole-graph"),
]


def real_relate():
    path = shutil.which(os.environ.get("RELATE", "relate"))
    if path is None:
        sys.exit("relate is not on PATH")
    return path


def strip_literals(statement):
    return LINE_COMMENT.sub("", STRING_LITERAL.sub("''", statement))


class PlanServer:
    def __init__(self, relate, safe):
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            self.port = probe.getsockname()[1]
        command = [relate, "serve", "--database", str(STORE), "--http", str(self.port), "--read-only", "--auth", "gate:gate"]
        if safe:
            command.append("--safe")
        self.process = subprocess.Popen(command, cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.root = f"http://127.0.0.1:{self.port}"
        deadline = time.monotonic() + SERVER_START_SECONDS
        while True:
            try:
                urllib.request.urlopen(self.root + "/", timeout=5).read()
                return
            except OSError:
                if self.process.poll() is not None or time.monotonic() > deadline:
                    self.stop()
                    sys.exit("relate serve did not start")
                time.sleep(0.2)

    def explain(self, statement, parameters):
        body = json.dumps({"statement": f"EXPLAIN {statement}", "parameters": dict(parameters)}).encode()
        request = urllib.request.Request(self.root + "/db/neo4j/query/v2", data=body, headers={"Content-Type": "application/json", "Authorization": "Basic " + b64encode(b"gate:gate").decode()})
        try:
            with urllib.request.urlopen(request, timeout=EXPLAIN_TIMEOUT_SECONDS) as response:
                return json.loads(response.read())
        except urllib.error.HTTPError as error:
            return json.loads(error.read())

    def stop(self):
        self.process.terminate()
        self.process.wait(timeout=30)


def plan_operators(plan):
    names = [plan["operatorType"].split("@")[0]]
    for child in plan.get("children", []):
        names.extend(plan_operators(child))
    return names


def dummy_parameters(statement):
    names = sorted(set(PARAMETER.findall(statement)))
    return [(name, NUMERIC_PARAMETERS.get(name, "x")) for name in names]


def parameters_of(arguments):
    pairs = [arguments[i + 1].split("=", 1) for i, argument in enumerate(arguments) if argument == "--param"]
    return [(name, parse_parameter(value)) for name, value in pairs]


def parse_parameter(value):
    try:
        return json.loads(value)
    except json.JSONDecodeError:
        return value


def statement_limit(statement):
    match = LIMIT_CLAUSE.search(statement)
    if match is None:
        return None
    return int(match.group(1)) if match.group(1).isdigit() else 0


def judge(servers, statement, parameters, has_timeout, expected_rows=None):
    failures = []
    answer = servers["plain"].explain(statement, parameters)
    if "queryPlan" not in answer:
        message = answer.get("errors", [{}])[0].get("message", "no plan returned")
        return ["does not parse: " + message.replace("\n", " ")[:160]], "n/a", "n/a"
    operators = plan_operators(answer["queryPlan"])
    written = [name for name in operators if name.startswith(WRITE_OPERATOR_PREFIXES)]
    keywords = sorted({match.upper() for match in WRITE_KEYWORDS.findall(strip_literals(statement))})
    if written or keywords:
        failures.append("writes: operators " + ",".join(written or ["none"]) + ", keywords " + ",".join(keywords or ["none"]))
    limit = statement_limit(statement)
    if limit is not None:
        bound = "limit"
        if expected_rows is not None and limit and expected_rows > limit:
            failures.append(f"recipe expects {expected_rows} rows but the statement has LIMIT {limit}")
    elif KEYED_PARAMETER.search(statement):
        bound = "keyed"
    elif has_timeout:
        bound = "whole graph with timeout"
    else:
        bound = "whole graph"
    return failures, bound, safe_mode_status(servers["safe"], statement, parameters)


def safe_mode_status(server, statement, parameters):
    if "queryPlan" in server.explain(statement, parameters):
        return "safe"
    if "queryPlan" in server.explain(f"{statement}\nLIMIT {SAFE_PROBE_LIMIT}", parameters):
        return "safe with LIMIT appended"
    return "refused by --safe"


def recipe_statements():
    recipes = RECIPE.findall(SKILL.read_text())
    if not recipes:
        sys.exit("no recipes found in agent/SKILL.md")
    with tempfile.TemporaryDirectory() as workdir:
        shim = Path(workdir) / "relate"
        shim.write_text(f"#!{sys.executable}\nimport json, os, sys\nwith open(os.environ['GATE_CAPTURE'], 'a') as f:\n    f.write(json.dumps(sys.argv[1:]) + '\\n')\n")
        shim.chmod(0o755)
        for number, title, command, expected in recipes:
            capture = Path(workdir) / f"capture-{number}.jsonl"
            capture.write_text("")
            environment = {**os.environ, "PATH": f"{workdir}:{os.environ['PATH']}", "GATE_CAPTURE": str(capture)}
            subprocess.run(command, shell=True, cwd=ROOT, env=environment, capture_output=True, text=True, timeout=60)
            calls = [json.loads(line) for line in capture.read_text().splitlines()]
            yield number, title, int(expected), calls


def judge_recipe(servers, calls, expected):
    if len(calls) != 1:
        return [f"recipe made {len(calls)} relate calls, expected 1"], "n/a", "n/a"
    arguments = calls[0]
    statement = arguments[-1]
    flags = arguments[:-1]
    failures = []
    if "--read-only" not in flags:
        failures.append("recipe does not pass --read-only")
    if "envelope" not in flags:
        failures.append("recipe does not use --mode envelope")
    more, bound, safe = judge(servers, statement, parameters_of(flags), "--timeout" in flags, expected)
    failures += more
    if bound == "whole graph":
        failures.append("whole-graph statement without --timeout or LIMIT")
    return failures, bound, safe


def negative_controls(servers):
    lines = []
    rejected = 0
    for label, statement, expected_fragment in NEGATIVE_CONTROLS:
        failures, bound, _ = judge(servers, statement, [], False)
        if bound == "whole graph":
            failures.append("whole-graph statement without --timeout or LIMIT")
        caught = any(expected_fragment in failure for failure in failures)
        rejected += caught
        lines.append(f"{'rejected' if caught else 'MISSED'}  control  {label}  {failures[0][:110] if failures else 'passed the gate'}")
    return lines, rejected


def run(relate, servers):
    version = subprocess.run([relate, "--version"], capture_output=True, text=True).stdout.splitlines()[0]
    lines = ["Relate by Neo4j Hackathon: LinkMap. Cypher gate", f"{version}, store: linkmap.rl, every statement planned with EXPLAIN on a read-only relate serve, nothing executed", "checks: parses, no write operator or keyword, bounded by LIMIT or a company key or a --timeout, recipes pass --read-only"]
    total = 0
    passed = 0
    for path in sorted((ROOT / "queries").glob("*.cypher")):
        statement = path.read_text()
        failures, bound, safe = judge(servers, statement, dummy_parameters(statement), False)
        total += 1
        passed += not failures
        lines.append(f"{'pass' if not failures else 'FAIL'}  file  queries/{path.name}  bound: {bound}  --safe: {safe}" + (f"  {'; '.join(failures)}" if failures else ""))
    for number, title, expected, calls in recipe_statements():
        failures, bound, safe = judge_recipe(servers, calls, expected)
        total += 1
        passed += not failures
        lines.append(f"{'pass' if not failures else 'FAIL'}  recipe {number}  {title}  bound: {bound}  --safe: {safe}" + (f"  {'; '.join(failures)}" if failures else ""))
    control_lines, rejected = negative_controls(servers)
    lines += control_lines
    lines.append(f"negative controls: {rejected} of {len(NEGATIVE_CONTROLS)} rejected")
    lines.append(f"{passed} of {total} passed")
    REPORT.parent.mkdir(exist_ok=True)
    REPORT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))
    return passed == total and rejected == len(NEGATIVE_CONTROLS)


def main():
    relate = real_relate()
    servers = {}
    try:
        servers["plain"] = PlanServer(relate, safe=False)
        servers["safe"] = PlanServer(relate, safe=True)
        ok = run(relate, servers)
    finally:
        for server in servers.values():
            server.stop()
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
