import json
import math
import os
import re
import queue
import shutil
import subprocess
import tempfile
import threading
import time
import logging
import urllib.request
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")

ROOT = Path(__file__).resolve().parents[1]
WORK = ROOT / "data" / "work" / "bughunt"
RELATE = shutil.which("relate") or str(Path.home() / ".local" / "bin" / "relate")
NODE = shutil.which("node") or "node"
WASM_RUNNER = ROOT / "scripts" / "diff_wasm.mjs"
CONTAINER = "linkmap-bughunt-neo4j"
IMAGE = "neo4j:community"
HTTP_PORT = 7477
BOLT_PORT = 7690
PASSWORD = "linkmap-bughunt"
STATEMENT_TIMEOUT = 60

DATE_RE = re.compile(r"^-?\d{4}-\d{2}-\d{2}$")
TIME_RE = re.compile(r"^(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(Z|[+-]\d{2}:\d{2}(?::\d{2})?)?(\[[^\]]+\])?$")
ELEMENT_ID_RE = re.compile(r"^\d+:[^:]*[A-Za-z-][^:]*:[A-Za-z]*\d+$")
DATETIME_RE = re.compile(r"^(-?\d{4}-\d{2}-\d{2})T(.+)$")


def relate_version():
    return subprocess.run([RELATE, "--version"], capture_output=True, text=True).stdout.splitlines()[0]


def canonical_time(text):
    m = TIME_RE.match(text)
    if not m:
        return None
    hh, mm, ss, frac, zone, region = m.groups()
    frac = (frac or "").rstrip("0")
    out = f"{hh}:{mm}:{ss or '00'}" + (f".{frac}" if frac else "")
    if zone == "Z":
        zone = "+00:00"
    if zone and zone.count(":") == 2 and zone.endswith(":00"):
        zone = zone[:-3]
    return out + (zone or "") + (region or "")


def canonical_string(text):
    if ELEMENT_ID_RE.match(text):
        return "<elementId>"
    if DATE_RE.match(text):
        return "date:" + text
    m = DATETIME_RE.match(text)
    if m:
        t = canonical_time(m.group(2))
        if t is not None:
            return "datetime:" + m.group(1) + "T" + t
    t = canonical_time(text)
    if t is not None and ":" in text:
        return "time:" + t
    if text in ("NaN",):
        return "float:NaN"
    if text in ("Inf", "Infinity", "+Inf"):
        return "float:Inf"
    if text in ("-Inf", "-Infinity"):
        return "float:-Inf"
    return text


def canonical(value):
    if isinstance(value, bool) or value is None:
        return value
    if isinstance(value, int):
        return value
    if isinstance(value, float):
        if math.isnan(value):
            return "float:NaN"
        if math.isinf(value):
            return "float:Inf" if value > 0 else "float:-Inf"
        return ("float", float(f"{value:.12g}"))
    if isinstance(value, str):
        return canonical_string(value)
    if isinstance(value, list):
        return [canonical(v) for v in value]
    if isinstance(value, dict):
        kind = value.get("kind")
        if kind == "node":
            return {"node": sorted(value.get("labels") or []), "props": canonical(value.get("properties") or {})}
        if kind == "relationship":
            return {"rel": value.get("type"), "props": canonical(value.get("properties") or {})}
        if "srid" in value and ("x" in value or "longitude" in value):
            coords = [value.get("x", value.get("longitude")), value.get("y", value.get("latitude"))]
            if "z" in value or "height" in value:
                coords.append(value.get("z", value.get("height")))
            return {"point": value["srid"], "coords": canonical([float(c) for c in coords])}
        if set(value) >= {"type", "dim", "values"}:
            return {"vector": canonical([float(v) for v in value["values"]])}
        return {k: canonical(v) for k, v in sorted(value.items())}
    return repr(value)


def sort_key(row):
    return json.dumps(row, sort_keys=True, default=str)


def has_order_by(stmt):
    tail = re.split(r"(?i)\bRETURN\b", stmt)[-1]
    return bool(re.search(r"(?i)\bORDER\s+BY\b", tail))


def close(a, b):
    if isinstance(a, tuple) and isinstance(b, tuple) and a[0] == b[0] == "float":
        return math.isclose(a[1], b[1], rel_tol=1e-9, abs_tol=1e-12)
    if isinstance(a, list) and isinstance(b, list):
        return len(a) == len(b) and all(close(x, y) for x, y in zip(a, b))
    if isinstance(a, dict) and isinstance(b, dict):
        return a.keys() == b.keys() and all(close(a[k], b[k]) for k in a)
    return a == b


def result_rows(result):
    if result.get("error"):
        return None
    cols = result["columns"]
    return [[canonical(row.get(c)) for c in cols] for row in result["rows"]]


def compare(left, right, ordered):
    le, re_ = left.get("error"), right.get("error")
    if le and re_:
        return "both-error", ""
    if le or re_:
        return "error-one-side", (le or re_)[:300]
    a, b = result_rows(left), result_rows(right)
    if len(a) != len(b):
        return "rows-differ", f"row count {len(a)} vs {len(b)}"
    if ordered and close(a, b):
        return "match", ""
    sa, sb = sorted(a, key=sort_key), sorted(b, key=sort_key)
    if close(sa, sb):
        return ("order-differs" if ordered else "match"), ""
    for x, y in zip(sa, sb):
        if not close(x, y):
            return "rows-differ", f"first differing row: {json.dumps(x, default=str)[:400]} vs {json.dumps(y, default=str)[:400]}"
    return "rows-differ", ""


def envelope_result(envelope):
    if envelope is None:
        return {"error": "no envelope"}
    if envelope.get("error"):
        err = envelope["error"]
        if isinstance(err, dict):
            return {"error": f"{err.get('kind', '')}: {err.get('message', '')}".strip(), "code": err.get("code"), "exit": err.get("exit_code")}
        return {"error": str(err)}
    return {"columns": envelope.get("columns", []), "rows": envelope.get("rows", []), "notifications": envelope.get("notifications", [])}


def footprint_gb(pid):
    out = subprocess.run(["top", "-l", "1", "-pid", str(pid), "-stats", "mem"], capture_output=True, text=True).stdout.strip().splitlines()
    text = out[-1].strip().rstrip("+-") if out else "0"
    scale = {"K": 1e-6, "M": 1e-3, "G": 1.0, "B": 1e-9}
    try:
        return float(text[:-1]) * scale.get(text[-1], 0)
    except (ValueError, IndexError):
        return 0.0


def cli_run(store, stmt, params=None, read_only=True, timeout=STATEMENT_TIMEOUT, extra=(), guard_gb=None):
    tmp = Path(tempfile.mkdtemp(prefix="diffcli-", dir=WORK))
    args = ["/usr/bin/time", "-l", RELATE, "--database", str(store), "--mode", "envelope", "--max-rows", "0", "--timeout", f"{timeout}s", *extra]
    if read_only:
        args.insert(3, "--read-only")
    for name, value in (params or {}).items():
        path = tmp / f"{name}.json"
        path.write_text(json.dumps(value))
        args += ["--fetch-params", f"{name}={path}"]
    stdin_text = None
    if len(stmt) > 100000:
        stdin_text = stmt
        args.append("query")
    else:
        args += ["-c", stmt]
    started = time.time()
    proc = subprocess.Popen(args, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    peak = 0.0
    killed = None
    if guard_gb:
        result_box = {}
        reader = threading.Thread(target=lambda: result_box.update(zip(("out", "err"), proc.communicate(stdin_text))), daemon=True)
        reader.start()
        child = None
        while reader.is_alive():
            if child is None:
                found = subprocess.run(["pgrep", "-P", str(proc.pid)], capture_output=True, text=True).stdout.split()
                child = found[0] if found else None
            if child:
                peak = max(peak, footprint_gb(child))
                if peak >= guard_gb:
                    subprocess.run(["kill", "-9", child])
                    killed = f"killed by the harness at a {peak:.0f} GB footprint after {time.time() - started:.1f} s"
            if time.time() - started > timeout + 60:
                proc.kill()
                killed = "HANG: no answer within the wall limit"
            reader.join(0.5)
        out, err = result_box.get("out", ""), result_box.get("err", "")
    else:
        try:
            out, err = proc.communicate(stdin_text, timeout=timeout + 30)
        except subprocess.TimeoutExpired:
            proc.kill()
            shutil.rmtree(tmp, ignore_errors=True)
            return {"error": "HANG: no answer within the wall limit", "hang": True, "ms": (time.time() - started) * 1000}
    shutil.rmtree(tmp, ignore_errors=True)
    rss = re.search(r"(\d+)\s+maximum resident set size", err)
    lines = [line for line in out.splitlines() if line.startswith("{")]
    envelope = json.loads(lines[-1]) if lines else None
    result = envelope_result(envelope)
    abnormal = "terminated abnormally" in err
    if envelope is None:
        result["error"] = (killed or (f"process killed by a signal ({err.strip().splitlines()[-1] if err.strip() else ''})" if abnormal else f"exit {proc.returncode}: " + re.sub(r"\s+\d+\s+[a-z ].*", "", err.strip())[:400]))
    result["exit"] = proc.returncode
    result["signal"] = "killed" if (abnormal or killed) else None
    result["rss"] = int(rss.group(1)) if rss else None
    result["footprint_gb"] = round(peak, 1) if guard_gb else None
    result["ms"] = (time.time() - started) * 1000
    result["stderr"] = "\n".join(l for l in err.splitlines() if "  " not in l[:12])[:400]
    return result


def wasm_run(setup, tests, timeout=STATEMENT_TIMEOUT):
    job = WORK / f"wasm-job-{os.getpid()}.json"
    job.write_text(json.dumps({"setup": [{"stmt": st["stmt"], "paramsJson": json.dumps(st["params"]) if st.get("params") else None} for st in setup], "tests": [{"stmt": t["stmt"], "paramsJson": json.dumps(t["params"]) if t.get("params") else None, "write": t.get("write", False)} for t in tests]}))
    out = {}
    start = 0
    while start < len(tests):
        proc = subprocess.Popen([NODE, "--max-old-space-size=4096", str(WASM_RUNNER), str(job), str(start)], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        lines = queue.Queue()
        threading.Thread(target=lambda: [lines.put(l) for l in proc.stdout] + [lines.put(None)], daemon=True).start()
        current = None
        finished = False
        ready_seen = False
        while True:
            try:
                line = lines.get(timeout=timeout if (current is not None or not ready_seen) else timeout * 10)
            except queue.Empty:
                proc.kill()
                if current is not None:
                    out[current] = {"error": f"HANG: no answer in {timeout} s", "hang": True, "ms": timeout * 1000}
                break
            if line is None:
                break
            record = json.loads(line)
            if record.get("ready"):
                ready_seen = True
            elif "begin" in record:
                current = record["begin"]
            elif "idx" in record:
                if "raw" in record:
                    res = envelope_result(json.loads(record["raw"]))
                else:
                    res = {"error": f"THROWN ({record.get('name')}, trap={record.get('trap')}): {record['thrown']}", "trap": record.get("trap"), "crash": True}
                res["ms"] = record["ms"]
                res["wasm_memory"] = record["memoryBytes"]
                out[record["idx"]] = res
                current = None
            elif record.get("done"):
                finished = True
            elif "setupError" in record:
                proc.kill()
                raise RuntimeError("wasm setup failed: " + json.dumps(record))
        proc.wait()
        err = proc.stderr.read()
        if finished:
            break
        if current is not None and current not in out:
            out[current] = {"error": f"PROCESS DIED (exit {proc.returncode}): {err.strip()[-400:]}", "crash": True}
        resumed = max(out) + 1 if out else start
        if resumed <= start:
            raise RuntimeError("wasm runner made no progress: " + err[-1000:])
        start = resumed
    job.unlink(missing_ok=True)
    return out


def wait_for_neo4j(deadline_s=240):
    deadline = time.time() + deadline_s
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"http://localhost:{HTTP_PORT}", timeout=2) as response:
                return json.loads(response.read())
        except OSError:
            time.sleep(2)
    raise RuntimeError("Neo4j did not start")


def start_neo4j(fresh=True):
    logging.getLogger("neo4j").setLevel(logging.ERROR)
    if fresh:
        subprocess.run(["docker", "rm", "-f", "-v", CONTAINER], capture_output=True)
        subprocess.run(["docker", "run", "-d", "--name", CONTAINER, "-p", f"127.0.0.1:{HTTP_PORT}:7474", "-p", f"127.0.0.1:{BOLT_PORT}:7687",
                        "-e", f"NEO4J_AUTH=neo4j/{PASSWORD}", "-e", "NEO4J_server_memory_heap_initial__size=1G",
                        "-e", "NEO4J_server_memory_heap_max__size=2G", "-e", "NEO4J_server_memory_pagecache_size=1G",
                        "-e", "NEO4J_db_transaction_timeout=180s", IMAGE], check=True, capture_output=True)
    info = wait_for_neo4j()
    from neo4j import GraphDatabase
    driver = GraphDatabase.driver(f"bolt://localhost:{BOLT_PORT}", auth=("neo4j", PASSWORD))
    deadline = time.time() + 120
    while True:
        try:
            driver.execute_query("RETURN 1")
            break
        except Exception:
            if time.time() > deadline:
                raise
            time.sleep(2)
    return driver, info


def stop_neo4j():
    subprocess.run(["docker", "rm", "-f", "-v", CONTAINER], capture_output=True)


def neo4j_value(value):
    from neo4j.graph import Node, Relationship, Path as NPath
    from neo4j import time as ntime
    from neo4j.spatial import Point
    if isinstance(value, Node):
        return {"kind": "node", "labels": sorted(value.labels), "properties": {k: neo4j_value(v) for k, v in value.items()}}
    if isinstance(value, Relationship):
        return {"kind": "relationship", "type": value.type, "properties": {k: neo4j_value(v) for k, v in value.items()}}
    if isinstance(value, NPath):
        out = []
        nodes = list(value.nodes)
        out.append(neo4j_value(nodes[0]))
        for i, rel in enumerate(value.relationships):
            out.append(neo4j_value(rel))
            out.append(neo4j_value(nodes[i + 1]))
        return out
    if isinstance(value, ntime.Duration):
        return value.iso_format()
    if isinstance(value, (ntime.Date, ntime.Time, ntime.DateTime)):
        text = value.iso_format()
        tz = getattr(value, "tzinfo", None)
        zone = getattr(tz, "zone", None) or getattr(tz, "key", None)
        if zone and zone not in ("UTC",) and "/" in zone:
            text += f"[{zone}]"
        return text
    if isinstance(value, Point):
        names = {4326: ("longitude", "latitude", "height"), 4979: ("longitude", "latitude", "height")}
        keys = names.get(value.srid, ("x", "y", "z"))
        out = {"srid": value.srid}
        for k, c in zip(keys, value):
            out[k] = c
        return out
    if isinstance(value, list):
        return [neo4j_value(v) for v in value]
    if isinstance(value, dict):
        return {k: neo4j_value(v) for k, v in value.items()}
    if hasattr(value, "to_native") and not isinstance(value, (int, float, str)):
        return neo4j_value(value.to_native())
    return value


def neo4j_run(driver, stmt, params=None, timeout=STATEMENT_TIMEOUT, write=False):
    from neo4j.exceptions import Neo4jError, DriverError
    started = time.time()
    try:
        with driver.session() as session:
            tx = session.begin_transaction(timeout=timeout)
            try:
                result = tx.run(stmt, params or {})
                keys = list(result.keys())
                records = [{k: neo4j_value(r[k]) for k in keys} for r in result]
                summary = result.consume()
                notes = [getattr(n, "description", str(n)) for n in (summary.summary_notifications if hasattr(summary, "summary_notifications") else [])]
                if write:
                    tx.commit()
            finally:
                if tx.closed() is False:
                    tx.rollback()
        return {"columns": keys, "rows": records, "notifications": notes, "ms": (time.time() - started) * 1000}
    except Neo4jError as error:
        return {"error": f"{error.code}: {error.message}"[:600], "code": error.code, "ms": (time.time() - started) * 1000}
    except (DriverError, ValueError, TypeError) as error:
        return {"error": f"driver: {type(error).__name__}: {error}"[:600], "ms": (time.time() - started) * 1000}
