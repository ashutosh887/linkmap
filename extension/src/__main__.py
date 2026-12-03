from __future__ import annotations

import csv
import json
import os
import re
import shutil
import sys
import time
import zipfile
from collections import defaultdict
from pathlib import Path
from typing import Any

import build_graph
import person_matching
import transfers

PROTOCOL_VERSION = "2025-06-18"
NAME = "linkmap"
VERSION = "1.0.0"
STAGING_DIR = "linkmap-import"
REPORT_DIR = "linkmap-reports"
SDN_FILE = "sdn.csv"
UK_XML_FILE = "UK-Sanctions-List.xml"
CEASED_SCOPE = "relevant"
CHUNK_BYTES = 7 * 1024 * 1024
LOAD_DIR_VARIABLE = "RELATE_LOAD_CSV_DIR"
PART_NAME = re.compile(r"psc_\d+\.tsv")
HEADER_COLUMN = re.compile(r"^(?P<name>[^:]*):?(?P<kind>[A-Za-z_]*)")


def read_envelope() -> dict[str, Any]:
    line = sys.stdin.readline()
    if not line:
        raise SystemExit("mcp: the host wrote no request envelope")
    return json.loads(line)


class Client:
    def __init__(self) -> None:
        self._next_id = 0
        self.caps: dict[str, Any] = {}
        self.capacity: dict[str, Any] = {}

    def _send(self, message: dict[str, Any]) -> None:
        sys.stdout.write(json.dumps(message, separators=(",", ":")) + "\n")
        sys.stdout.flush()

    def request(self, method: str, params: dict[str, Any]) -> dict[str, Any]:
        self._next_id += 1
        request_id = self._next_id
        self._send({"jsonrpc": "2.0", "id": request_id, "method": method, "params": params})
        while True:
            line = sys.stdin.readline()
            if not line:
                raise SystemExit(f"mcp: the host closed the session before answering {method}")
            message = json.loads(line)
            if message.get("id") != request_id:
                continue
            if "error" in message:
                raise SystemExit(f"mcp: {method} refused: {json.dumps(message['error'])}")
            return message.get("result", {})

    def start(self) -> dict[str, Any]:
        envelope = read_envelope()
        result = self.request(
            "initialize",
            {"protocolVersion": PROTOCOL_VERSION, "capabilities": {},
             "clientInfo": {"name": NAME, "version": VERSION}},
        )
        answered = result.get("protocolVersion")
        if answered != PROTOCOL_VERSION:
            raise SystemExit(f"mcp: the host speaks {answered!r}, not {PROTOCOL_VERSION!r}")
        self.caps = result.get("caps", {})
        self.capacity = result.get("capacity", {})
        self._send({"jsonrpc": "2.0", "method": "notifications/initialized"})
        return envelope

    def call(self, tool: str, arguments: dict[str, Any]) -> dict[str, Any]:
        result = self.request("tools/call", {"name": tool, "arguments": arguments})
        for block in result.get("content", []):
            if block.get("type") == "text":
                return json.loads(block["text"])
        raise SystemExit(f"mcp: '{tool}' answered no text content")


def log(message: str) -> None:
    print(f"{NAME}: {message}", file=sys.stderr, flush=True)


def bundled_text(name: str) -> str:
    here = Path(__file__).parent
    if here.is_dir():
        return (here / name).read_text()
    with zipfile.ZipFile(here) as archive:
        return archive.read(name).decode()


def split_csv(path: Path) -> tuple[list[str], list[str] | None, list[tuple[Path, int]]]:
    chunks: list[tuple[Path, int]] = []
    first = None
    with open(path, newline="") as source:
        reader = csv.reader(source)
        header = next(reader)
        sink = writer = None
        size = rows = 0
        for row in reader:
            first = first or row
            if sink is None:
                chunk = path.with_name(f"{path.stem}.{len(chunks) + 1}.csv")
                sink = open(chunk, "w", newline="")
                writer = csv.writer(sink)
                size = writer.writerow(header)
                rows = 0
            size += writer.writerow(row)
            rows += 1
            if size >= CHUNK_BYTES:
                sink.close()
                chunks.append((chunk, rows))
                sink = None
        if sink is not None:
            sink.close()
            chunks.append((chunk, rows))
    path.unlink()
    return header, first, chunks


def column_value(header: str) -> str:
    kind = HEADER_COLUMN.match(header)["kind"]
    reference = f"row.`{header}`"
    if kind == "int":
        return f"toInteger({reference})"
    if kind == "boolean":
        return f"toBoolean({reference})"
    return f"CASE WHEN {reference} = '' THEN null ELSE {reference} END"


def column_name(header: str) -> str:
    name = HEADER_COLUMN.match(header)["name"]
    return "id" if header.startswith("id:") else name


def node_statement(label: str, header: list[str], url: str) -> str:
    sets = ", ".join(f"n.`{column_name(h)}` = {column_value(h)}" for h in header if not h.startswith("id:"))
    return (f"LOAD CSV WITH HEADERS FROM '{url}' AS row "
            f"CREATE (n:{label} {{id: row.`{header[0]}`}}) SET {sets}")


def relationship_statement(kind: str, start_label: str, end_label: str, header: list[str], url: str) -> str:
    sets = ", ".join(f"r.`{column_name(h)}` = {column_value(h)}" for h in header[2:])
    return (f"LOAD CSV WITH HEADERS FROM '{url}' AS row "
            f"MATCH (a:{start_label} {{id: row.`{header[0]}`}}) MATCH (b:{end_label} {{id: row.`{header[1]}`}}) "
            f"CREATE (a)-[r:{kind}]->(b) SET {sets}")


def load(client: Client, statement: str, expected: int, created_key: str, what: str) -> None:
    started = time.time()
    result = client.call("write_cypher", {"statement": statement})
    created = result.get("counts", {}).get(created_key, 0)
    log(f"{what}: {created} of {expected} rows loaded in {time.time() - started:.0f}s")
    if created != expected:
        raise SystemExit(f"{what}: expected {expected} {created_key}, the store reports {created}")


def count(client: Client, statement: str) -> int:
    return next(iter(client.call("read_cypher", {"statement": statement})["rows"][0].values()))


def person_matching_steps(client: Client, files: dict[str, Any], load_root: Path) -> int:
    def write(statement: str) -> None:
        client.call("write_cypher", {"statement": statement})

    def fetch(shard: int) -> list[dict[str, Any]]:
        write(person_matching.search_statement(shard, sink=True))
        found = client.call("read_cypher", {"statement": person_matching.CANDIDATE_READ})["rows"]
        write(person_matching.CANDIDATE_DELETE)
        return found

    def schema(statement: str) -> None:
        client.call("update_schema", {"statement": statement})

    return person_matching.run_steps(files, load_root, write, fetch, schema)


def walk(client: Client, envelope: dict[str, Any]) -> None:
    load_dir = os.environ.get(LOAD_DIR_VARIABLE, "")
    if not load_dir:
        raise SystemExit(
            f"{NAME}: set {LOAD_DIR_VARIABLE} to an absolute directory before relate run; "
            "relate only lets LOAD CSV read under it, and the importer stages its CSVs there")
    load_root = Path(load_dir).resolve()
    work_dir = Path(envelope["work-dir"] or load_root).resolve()
    max_companies = envelope["max-companies"]
    build_graph.use_work_dir(work_dir)
    parts = sorted(str(path) for path in work_dir.glob("psc_*.tsv") if PART_NAME.fullmatch(path.name))
    if not parts:
        raise SystemExit(f"{NAME}: no psc_N.tsv parts in {work_dir}; run scripts/extract_psc.py first")
    for required in (SDN_FILE, UK_XML_FILE):
        if not (work_dir / required).is_file():
            raise SystemExit(f"{NAME}: {required} is missing from {work_dir}; the person-matching and ceased-owner steps read it")
    staging = load_root / STAGING_DIR
    report_dir = work_dir / REPORT_DIR
    report_dir.mkdir(exist_ok=True)
    transfers.use_sources(work_dir / UK_XML_FILE, report_dir)
    person_matching.use_sources(work_dir / SDN_FILE, work_dir / UK_XML_FILE)
    started = time.time()
    registry = build_graph.load_company_names()
    registered, companies, corporate_edges = build_graph.select(parts, max_companies)
    stats = defaultdict(int)
    files, _ = build_graph.write_graph(parts, registered, companies, corporate_edges, registry, stats, staging)
    ceased = transfers.extend_graph(build_graph, files, staging, work_dir, CEASED_SCOPE)
    log(f"ceased owners: {ceased.get('OWNED_edges', 0)} OWNED edges staged")
    matching_files = person_matching.prepare_files(staging, work_dir, build_graph.person_normalised)
    log(f"staged CSVs in {staging} in {time.time() - started:.0f}s")

    prefix_labels = {}
    node_files = {}
    for label, file_name in build_graph.NODE_FILES.items():
        header, first, chunks = split_csv(staging / file_name)
        node_files[label] = (header, chunks)
        if first:
            prefix_labels[first[0][0]] = label
        client.call("update_schema", {"statement": f"CREATE INDEX import_{label}_id IF NOT EXISTS FOR (n:{label}) ON (n.id)"})
    relationship_files = []
    for kind, paths in files.items():
        for path in paths:
            header, first, chunks = split_csv(path)
            if first:
                relationship_files.append((kind, prefix_labels[first[0][0]], prefix_labels[first[1][0]], header, chunks))
    for label, (header, chunks) in node_files.items():
        for chunk, rows in chunks:
            load(client, node_statement(label, header, f"file:///{STAGING_DIR}/{chunk.name}"), rows, "nodes_created", f"{label} nodes {chunk.name}")
    for kind, start_label, end_label, header, chunks in relationship_files:
        for chunk, rows in chunks:
            statement = relationship_statement(kind, start_label, end_label, header, f"file:///{STAGING_DIR}/{chunk.name}")
            load(client, statement, rows, "relationships_created", f"{kind} {chunk.name}")
    for statement in (*build_graph.INDEX_STATEMENTS, bundled_text("create_indexes.cypher")):
        client.call("update_schema", {"statement": statement})
    matching_started = time.time()
    search_rows = person_matching_steps(client, matching_files, load_root)
    log(f"person matching: {search_rows} vector search rows in {time.time() - matching_started:.0f}s")
    if not envelope["keep-csv"]:
        shutil.rmtree(staging)

    nodes = count(client, "MATCH (n) RETURN count(n) AS nodes")
    relationships = count(client, "MATCH ()-[r]->() RETURN count(r) AS relationships")
    client.call(
        "report_output",
        {
            "text": (f"{NAME}: {nodes} nodes and {relationships} relationships from {len(parts)} PSC parts "
                     f"in {time.time() - started:.0f}s"),
            "starters": [
                "MATCH (c:Company)-[l:LISTED_AS]->(s:Sanctioned) WHERE l.exact_id "
                "RETURN c.number, c.name, s.name LIMIT 10",
                "MATCH (p:Person)-[l:LISTED_AS|UK_LISTED_AS {match_strength: 'dob_match'}]->(s) "
                "RETURN p.name, type(l), s.name LIMIT 10",
                "MATCH (a)-[o:OWNED]->(c:Company) RETURN a.name, c.number, o.ceased_on LIMIT 10",
                "MATCH (n) RETURN labels(n)[0] AS label, count(*) AS n ORDER BY label",
            ],
        },
    )


def main() -> None:
    client = Client()
    walk(client, client.start())


if __name__ == "__main__":
    main()
