import argparse
import json
import re
import subprocess
import sys
from pathlib import Path
import os

os.environ.setdefault("RELATE_MAX_ROWS", "0")

ROOT = Path(__file__).resolve().parent.parent
RELATE = "relate"
TARGET = ROOT / "scripts" / "relate_fixture.sh"
VECTOR_TYPE = re.compile(r"^VECTOR<(\w+)(?: NOT NULL)?>\((\d+)\)")
VECTOR_COORDINATES = {"INTEGER8": "INT8", "INTEGER16": "INT16", "INTEGER32": "INT32", "INTEGER": "INT64", "FLOAT32": "FLOAT32", "FLOAT": "FLOAT64"}
SCHEMA_SCRIPT = (
    "CALL db.schema.nodeTypeProperties() YIELD nodeLabels, propertyName, propertyTypes RETURN 'node' AS kind, nodeLabels AS labels, propertyName, propertyTypes;\n"
    "CALL db.schema.relTypeProperties() YIELD relType, propertyName, propertyTypes RETURN 'rel' AS kind, relType AS labels, propertyName, propertyTypes;\n"
    "CALL db.schema.visualization() YIELD nodes, relationships RETURN 'graph' AS kind, nodes, relationships;\n"
    "SHOW INDEXES YIELD name, type, entityType, labelsOrTypes, properties, options WHERE type <> 'LOOKUP' RETURN 'index' AS kind, name, type, entityType, labelsOrTypes, properties, options ORDER BY name;\n"
    "SHOW CONSTRAINTS YIELD name RETURN 'constraint' AS kind, name;\n"
)


def store_name(path):
    return path.stem.removeprefix("linkmap").lstrip("-") or "main"


def stores():
    return {store_name(path): path for path in sorted(ROOT.glob("linkmap*.rl"))}


def read_schema(store):
    completed = subprocess.run([RELATE, "query", "--database", str(store), "--read-only", "--mode", "jsonl", "--max-rows", "0"],
                               input=SCHEMA_SCRIPT, capture_output=True, text=True, check=True)
    return [json.loads(line) for line in completed.stdout.splitlines() if line.strip()]


def literal(property_type):
    base = property_type.replace(" NOT NULL", "")
    vector = VECTOR_TYPE.match(property_type)
    if vector:
        coordinate, dimensions = vector.groups()
        return f"vector([x IN range(1, {dimensions}) | 1], {dimensions}, {VECTOR_COORDINATES[coordinate]})"
    if base.startswith("LIST<"):
        return f"[{literal(base[5:-1])}]"
    return {"STRING": "'x'", "INTEGER": "0", "FLOAT": "0.5", "BOOLEAN": "false", "DATE": "date('2026-01-01')",
            "LOCAL DATETIME": "localdatetime('2026-01-01T00:00:00')", "ZONED DATETIME": "datetime('2026-01-01T00:00:00Z')"}[base]


def property_map(rows):
    pairs = sorted((row["propertyName"], literal(row["propertyTypes"][0])) for row in rows if row["propertyName"] and row["propertyTypes"])
    return "{" + ", ".join(f"`{name}`: {value}" for name, value in pairs) + "}"


def index_statement(row):
    label = row["labelsOrTypes"][0]
    config = (row.get("options") or {}).get("indexConfig") or {}
    if row["type"] == "RANGE":
        columns = ", ".join(f"n.`{name}`" for name in row["properties"])
        return f"CREATE INDEX `{row['name']}` IF NOT EXISTS FOR (n:`{label}`) ON ({columns})"
    if row["type"] == "FULLTEXT":
        columns = ", ".join(f"n.`{name}`" for name in row["properties"])
        analyzer = config.get("fulltext.analyzer", "standard")
        return (f"CREATE FULLTEXT INDEX `{row['name']}` IF NOT EXISTS FOR (n:`{label}`) ON EACH [{columns}] "
                f"OPTIONS {{indexConfig: {{`fulltext.analyzer`: '{analyzer}'}}}}")
    if row["type"] == "VECTOR":
        vector_property, *filters = row["properties"]
        with_clause = f" WITH [{', '.join(f'n.`{name}`' for name in filters)}]" if filters else ""
        return (f"CREATE VECTOR INDEX `{row['name']}` IF NOT EXISTS FOR (n:`{label}`) ON (n.`{vector_property}`){with_clause} "
                f"OPTIONS {{indexConfig: {{`vector.dimensions`: {config['vector.dimensions']}, "
                f"`vector.similarity_function`: '{config['vector.similarity_function'].lower()}'}}}}")
    raise SystemExit(f"index type {row['type']} has no fixture form")


def fixture_statements(rows):
    nodes = {}
    rels = {}
    graph = next(row for row in rows if row["kind"] == "graph")
    for row in rows:
        if row["kind"] == "node":
            nodes.setdefault(tuple(row["labels"]), []).append(row)
        elif row["kind"] == "rel":
            rels.setdefault(row["labels"].strip("[:]"), []).append(row)
    statements = []
    for labels in sorted(nodes):
        label_text = "".join(f":`{label}`" for label in labels)
        statements.append(f"CREATE ({label_text} {property_map(nodes[labels])})")
    node_labels = {node["id"]: tuple(node["labels"]) for node in graph["nodes"]}
    triples = sorted({(rel["type"], node_labels[rel["start_node"]], node_labels[rel["end_node"]]) for rel in graph["relationships"]})
    for kind, start, end in triples:
        start_text = "".join(f":`{label}`" for label in start)
        end_text = "".join(f":`{label}`" for label in end)
        statements.append(f"MATCH (a{start_text}) MATCH (b{end_text}) WITH a, b LIMIT 1 "
                          f"CREATE (a)-[:`{kind}` {property_map(rels.get(kind, []))}]->(b)")
    statements += [index_statement(row) for row in rows if row["kind"] == "index"]
    constraints = [row["name"] for row in rows if row["kind"] == "constraint"]
    if constraints:
        raise SystemExit(f"constraints {constraints} have no fixture form")
    return statements


def render(schemas):
    lines = ["#!/usr/bin/env bash", "set -euo pipefail",
             "out=\"${1:?usage: scripts/relate_fixture.sh <empty directory>}\"",
             "mkdir -p \"$out\""]
    for name, statements in schemas.items():
        lines.append(f"rm -f \"$out/{name}.rl\"")
        lines.append(f"relate query --database \"$out/{name}.rl\" --mode envelope --max-rows 0 > /dev/null <<'CYPHER'")
        lines += [statement + ";" for statement in statements]
        lines.append("CYPHER")
        lines.append(f"echo \"fixture {name}: $out/{name}.rl\"")
    return "\n".join(lines) + "\n"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    schemas = {}
    found = stores()
    if not found:
        sys.exit("no linkmap*.rl store at the repo root")
    for name, store in found.items():
        schemas[name] = fixture_statements(read_schema(store))
    text = render(schemas)
    if args.check:
        same = TARGET.exists() and TARGET.read_text() == text
        print(f"scripts/relate_fixture.sh matches the stores: {same}")
        sys.exit(0 if same else 1)
    TARGET.write_text(text)
    TARGET.chmod(0o755)
    for name, statements in schemas.items():
        print(f"{name}: {len(statements)} statements")


if __name__ == "__main__":
    main()
