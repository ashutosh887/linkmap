import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "results" / "no_clone_timing.txt"
IDENTITY = json.loads((ROOT / "facts" / "identity.json").read_text())
BASE = IDENTITY["store_url"].rsplit("/", 1)[0]
RELATE = os.environ.get("RELATE", shutil.which("relate") or str(Path.home() / ".local" / "bin" / "relate"))
DEMO = IDENTITY["demo_company"]["number"]
COUNT = "MATCH (c:Company) RETURN count(c) AS companies"
STORES = {
    "linkmap.rl": "ofac_50",
    "linkmap-lv.rl": "count",
    "linkmap-ee.rl": "count",
    "linkmap-sk.rl": "count",
}


def statement_for(kind):
    if kind == "ofac_50":
        return (ROOT / "queries" / "ofac_50.cypher").read_text(), {"number": DEMO}
    return COUNT, {}


def rss_bytes(usage):
    return usage.ru_maxrss if sys.platform == "darwin" else usage.ru_maxrss * 1024


def timed_with_rss(command):
    with tempfile.TemporaryFile() as errors:
        started = time.perf_counter()
        process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=errors)
        stdout = process.stdout.read()
        _, status, usage = os.wait4(process.pid, 0)
        seconds = time.perf_counter() - started
        errors.seek(0)
        stderr = errors.read().decode("utf-8", "replace").strip()[-300:]
    return {"seconds": seconds, "code": os.waitstatus_to_exitcode(status), "stdout": stdout.decode(),
            "stderr": stderr, "rss": rss_bytes(usage)}


def relate_command(statement, parameters, database=None, load=None):
    command = [RELATE, "--mode", "jsonl", "--timeout", "600000"]
    if load:
        command += ["--load", load]
    else:
        command += ["--database", str(database), "--read-only"]
    for name, value in parameters.items():
        command += ["--param", f"{name}={json.dumps(value)}"]
    return command + [statement]


def answer(stdout, kind):
    rows = [json.loads(line) for line in stdout.splitlines() if line.startswith("{")]
    if kind == "count":
        return f"companies {rows[0]['companies']}" if rows else "no rows"
    if not rows:
        return "no rows"
    row = rows[0]
    verdict = "blocked" if row["confirmed"] else "possibly blocked" if row["possible"] else "not blocked"
    return f"{row['number']} {row['name']}: {row['lo_pct']:.2f}% to {row['hi_pct']:.2f}% {verdict}"


def download(url, path):
    started = time.perf_counter()
    request = urllib.request.Request(url, headers={"User-Agent": "linkmap-no-clone-timing"})
    digest = hashlib.sha256()
    with urllib.request.urlopen(request, timeout=600) as response, open(path, "wb") as sink:
        for block in iter(lambda: response.read(1 << 20), b""):
            digest.update(block)
            sink.write(block)
    return time.perf_counter() - started, digest.hexdigest()


def measure(name, kind, work):
    url = f"{BASE}/{name}"
    statement, parameters = statement_for(kind)
    lines = [f"store {name} ({url})"]
    loaded = timed_with_rss(relate_command(statement, parameters, load=url))
    if loaded["code"] != 0:
        lines.append(f"  relate --load <url>: exit {loaded['code']} after {loaded['seconds']:.1f} s: {loaded['stderr']}")
        load_answer = None
    else:
        load_answer = answer(loaded["stdout"], kind)
        lines.append(f"  relate --load <url>: {loaded['seconds']:.1f} s total, peak memory {loaded['rss'] / 1e6:.0f} MB, answer: {load_answer}")
    path = work / name
    fetch_seconds, sha = download(url, path)
    size = path.stat().st_size
    opened = timed_with_rss(relate_command(statement, parameters, database=path))
    open_answer = answer(opened["stdout"], kind) if opened["code"] == 0 else f"exit {opened['code']}: {opened['stderr']}"
    lines.append(f"  curl download: {fetch_seconds:.1f} s for {size:,} bytes ({size / 1e6 / fetch_seconds:.1f} MB/s), sha256 {sha}")
    lines.append(f"  local open --read-only: {opened['seconds']:.1f} s, peak memory {opened['rss'] / 1e6:.0f} MB, answer: {open_answer}")
    lines.append(f"  download + local open: {fetch_seconds + opened['seconds']:.1f} s")
    lines.append(f"  same answer both ways: {'yes' if load_answer == open_answer else 'no'}")
    path.unlink()
    return lines, {"name": name, "load": loaded["seconds"] if loaded["code"] == 0 else None,
                   "curl_open": fetch_seconds + opened["seconds"], "bytes": size, "sha256": sha}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("stores", nargs="*", default=list(STORES))
    parser.add_argument("--output", type=Path, default=OUTPUT)
    parser.add_argument("--append", action="store_true")
    args = parser.parse_args()
    version = subprocess.run([RELATE, "--version"], capture_output=True, text=True).stdout.splitlines()[0]
    lines = [f"no-clone timing: {datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')}, {version}, {sys.platform}",
             f"query on linkmap.rl: queries/ofac_50.cypher for the demo company {DEMO}; on the country stores: {COUNT}",
             "each store is timed twice from the same CloudFront URL: relate --load <url> (fetch to a temp copy, load into memory, query), "
             "then curl download + relate --database <file> --read-only (open, query)"]
    summary = []
    with tempfile.TemporaryDirectory() as work:
        for name in args.stores:
            store_lines, row = measure(name, STORES.get(name, "count"), Path(work))
            lines += store_lines
            summary.append(row)
    lines.append("")
    for row in summary:
        faster = "n/a" if row["load"] is None else ("--load" if row["load"] < row["curl_open"] else "curl + open")
        load = "failed" if row["load"] is None else f"{row['load']:.1f} s"
        lines.append(f"{row['name']}: --load {load}, "
                     f"curl + open {row['curl_open']:.1f} s, faster: {faster}")
    text = "\n".join(lines) + "\n"
    if args.append and args.output.exists():
        text = args.output.read_text() + "\n" + text
    args.output.write_text(text)
    print(text, end="")


if __name__ == "__main__":
    main()
