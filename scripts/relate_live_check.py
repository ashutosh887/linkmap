import argparse
import json
import os
import shutil
import socket
import subprocess
import sys
import time
import urllib.request
from base64 import b64encode
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "linkmap-global.rl"
SCREEN = (ROOT / "queries" / "global_screen.cypher").read_text()
AUTH = "live:live"
POLL_SECONDS = 0.025
WAIT_SECONDS = 30
TEST_ID = "LIVE-TEST-ROW"
PICK = """MATCH (p:Entity)-[:CONSOLIDATES {kind: 'direct'}]->(e:Entity)
WHERE NOT EXISTS { MATCH (e)<-[:CONSOLIDATES*0..12]-(x:Entity)-[:LISTED_AS|UK_LISTED_AS|EU_LISTED_AS]->() }
  AND e.country = 'GB'
RETURN e.lei AS lei, p.lei AS parent_lei
ORDER BY e.lei LIMIT 1"""
ADD = f"""MATCH (p:Entity {{lei: $parent}})
CREATE (s:Sanctioned {{id: '{TEST_ID}', list_id: -1, name: 'TEST ROW ADDED BY scripts/relate_live_check.py', programme: 'TEST', type: 'entity'}})
CREATE (p)-[l:LISTED_AS {{strong: true, match_strength: 'test', method: 'test row', alias_only: false, candidates: 1, country_conflict: false, exact_id: true, lei_candidates: 1, list_countries: '', name_field: 'test', normalised_name: 'TEST'}}]->(s)
RETURN count(s) AS nodes_created, count(l) AS relationships_created"""
REMOVE = f"MATCH (s:Sanctioned {{id: '{TEST_ID}'}}) DETACH DELETE s RETURN count(*) AS nodes_deleted"


class Server:
    def __init__(self, store, freshness):
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            self.port = probe.getsockname()[1]
        self.process = subprocess.Popen(["relate", "serve", "--database", str(store), f"--read-only={freshness}", "--http", str(self.port), "--auth", AUTH],
                                        stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True, env={**os.environ, "DO_NOT_TRACK": "1"})
        deadline = time.monotonic() + 60
        while True:
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{self.port}/", timeout=2).read()
                return
            except OSError:
                if self.process.poll() is not None or time.monotonic() > deadline:
                    sys.exit("relate serve did not start: " + (self.process.stderr.read() if self.process.poll() is not None else "timeout"))
                time.sleep(0.1)

    def run(self, statement, parameters):
        body = json.dumps({"statement": statement, "parameters": parameters}).encode()
        request = urllib.request.Request(f"http://127.0.0.1:{self.port}/db/neo4j/query/v2", data=body,
                                         headers={"Content-Type": "application/json", "Authorization": "Basic " + b64encode(AUTH.encode()).decode()})
        answer = json.loads(urllib.request.urlopen(request, timeout=60).read())
        if "errors" in answer and answer["errors"]:
            sys.exit(f"statement failed: {answer['errors']}")
        fields = answer["data"]["fields"]
        return [dict(zip(fields, values)) for values in answer["data"]["values"]]

    def stop(self):
        self.process.terminate()
        self.process.wait(timeout=30)


def ofac(server, lei):
    rows = server.run(SCREEN, {"lei": lei})
    return next(row["verdict"] for row in rows if row["regime"] == "OFAC")


def write(store, statement, parameters):
    command = ["relate", "--database", str(store), "--mode", "envelope"]
    for name, value in parameters.items():
        command += ["--param", f"{name}={value}"]
    started = time.monotonic()
    completed = subprocess.run(command + [statement], capture_output=True, text=True, env={**os.environ, "DO_NOT_TRACK": "1"})
    if completed.returncode:
        sys.exit(f"writer exited {completed.returncode}: {completed.stdout}{completed.stderr}")
    envelope = json.loads(completed.stdout.splitlines()[0])
    return time.monotonic(), time.monotonic() - started, envelope["rows"][0]


def wait_for(server, lei, expected, since):
    deadline = since + WAIT_SECONDS
    polls = 0
    while time.monotonic() < deadline:
        polls += 1
        verdict = ofac(server, lei)
        if verdict == expected:
            return verdict, (time.monotonic() - since) * 1000, polls
        time.sleep(POLL_SECONDS)
    return ofac(server, lei), None, polls


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--work", type=Path, default=ROOT / "data" / "work" / "live")
    parser.add_argument("--output", type=Path, default=ROOT / "results" / "relate_live_check.txt")
    args = parser.parse_args()
    if args.work.exists():
        shutil.rmtree(args.work)
    args.work.mkdir(parents=True)
    store = args.work / "global"
    subprocess.run(["relate", "clone", str(SOURCE), str(store)], check=True, capture_output=True)
    lines = [
        "command: python3 scripts/relate_live_check.py",
        "Relate by Neo4j Hackathon: LinkMap. --read-only=live: a reader follows a writer while a sanctions row is added and removed",
        f"store: relate clone linkmap-global.rl {store.relative_to(ROOT)} (a directory store; live follow refuses .rl files), so the committed store is never written",
        "reader: relate serve --read-only=live over HTTP, running queries/global_screen.cypher unchanged; control: relate serve --read-only (snapshot) started at the same time",
        "writer: separate one-shot relate processes on the same directory, each a commit; the row is a test row on the copy, never on a real list",
        "",
    ]
    live = Server(store, "live")
    snapshot = Server(store, "snapshot")
    try:
        target = live.run(PICK, {})[0]
        lei = target["lei"]
        lines.append(f"entity: LEI {lei}, direct parent LEI {target['parent_lei']}, no listing anywhere on its chain (first GB entity by LEI with a direct parent and a clean chain)")
        lines.append(f"before: live reader OFAC verdict {ofac(live, lei)!r}; snapshot reader {ofac(snapshot, lei)!r}")
        finished, writer_seconds, counters = write(store, ADD, {"parent": target["parent_lei"]})
        verdict, latency, polls = wait_for(live, lei, "CONTROL INDICATED, PERCENTAGE UNKNOWN", finished)
        lines.append(f"writer added Sanctioned {TEST_ID} and a strong LISTED_AS from the parent ({writer_seconds * 1000:.0f} ms, process start to exit; {json.dumps(counters)})")
        lines.append(f"after add: live reader {verdict!r}, seen on poll {polls}, {latency:.0f} ms after the writer exited (the time includes the screen statement itself)" if latency is not None else f"after add: live reader still {verdict!r} after {WAIT_SECONDS} s")
        lines.append(f"after add: snapshot reader {ofac(snapshot, lei)!r} (frozen at its open)")
        added_seen = latency is not None
        finished, writer_seconds, counters = write(store, REMOVE, {})
        verdict, latency, polls = wait_for(live, lei, "NO LISTING FOUND", finished)
        lines.append(f"writer removed the test row ({writer_seconds * 1000:.0f} ms; {json.dumps(counters)})")
        lines.append(f"after remove: live reader {verdict!r}, seen on poll {polls}, {latency:.0f} ms after the writer exited" if latency is not None else f"after remove: live reader still {verdict!r} after {WAIT_SECONDS} s")
        removed_seen = latency is not None
    finally:
        live.stop()
        snapshot.stop()
    fresh = Server(store, "snapshot")
    try:
        lines.append(f"a new snapshot reader opened afterwards: {ofac(fresh, lei)!r}; test rows left: {fresh.run(f'MATCH (s:Sanctioned {{id: $id}}) RETURN count(s) AS n', {'id': TEST_ID})[0]['n']}")
    finally:
        fresh.stop()
    lines += ["", f"live follow picked up the add: {added_seen}; the removal: {removed_seen}"]
    args.output.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))
    shutil.rmtree(args.work)
    sys.exit(0 if added_seen and removed_seen else 1)


if __name__ == "__main__":
    main()
