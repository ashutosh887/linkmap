import json
import os
import subprocess
from pathlib import Path

os.environ.setdefault("RELATE_MAX_ROWS", "0")

ROOT = Path(__file__).resolve().parent.parent
STORE = ROOT / "linkmap.rl"
OUT = ROOT / "results" / "schema_counts.json"
RELATE = os.environ.get("RELATE", "relate")
STATEMENTS = {
    "nodes": "MATCH (n) RETURN labels(n)[0] AS name, count(n) AS count ORDER BY name",
    "relationships": "MATCH ()-[r]->() RETURN type(r) AS name, count(r) AS count ORDER BY name",
}


def rows(statement):
    result = subprocess.run([RELATE, "--database", str(STORE), "--read-only", "--mode", "jsonl", "--timeout", "600000", statement],
                            check=True, capture_output=True, text=True)
    return [json.loads(line) for line in result.stdout.splitlines() if line.startswith("{")]


def main():
    counts = {kind: {row["name"]: row["count"] for row in rows(statement)} for kind, statement in STATEMENTS.items()}
    OUT.write_text(json.dumps(counts, indent=2) + "\n")
    print(OUT.read_text(), end="")


if __name__ == "__main__":
    main()
