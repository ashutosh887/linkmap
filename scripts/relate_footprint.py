import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "results" / "relate_footprint.txt"
SCANNED = ("scripts/", "queries/", "web/src/", "web/build/", "web/package.json", "agent/", "extension/", "notebooks/", "setup.sh", ".github/")
SKIPPED = ("scripts/relate_footprint.py",)
COPY_ONLY = ("web/src/content/",)
SOURCE_SUFFIXES = (".py", ".mjs", ".js", ".ts", ".tsx", ".cypher", ".sh", ".ipynb", ".yml", ".json")
PREFERRED = ("web/src/engine/", "web/src/", "queries/", "agent/server/", "scripts/", "extension/", "notebooks/", "setup.sh", ".github/", "agent/")

FAMILIES = [
    ("Store", "single-file .rl store", r"--database\s+\S*\.rl\b|['\"][^'\"]*\.rl['\"]"),
    ("Store", "directory store or snapshot format", r"--snapshot-format|snapshot_codec|directory store"),
    ("CLI", "relate query (one-shot or script)", r"\brelate\b[^\n]*--database|\[\s*RELATE\s*,|\"query\",\s*\"--database\""),
    ("CLI", "relate import", r"\brelate\b[^\n]*\bimport\b\s+--|\"import\",\s*\""),
    ("CLI", "relate clone", r"\"clone\"|relate clone"),
    ("CLI", "relate info", r"\"info\"|relate info"),
    ("CLI", "relate pull", r"\"pull\"|relate pull"),
    ("CLI", "relate push", r"\"push\"|relate push"),
    ("CLI", "relate serve over HTTP", r"\"serve\"[^\n]*\"--http\"|serve --http|/db/neo4j/query/v2"),
    ("CLI", "relate serve over Bolt", r"--bolt|bolt://"),
    ("CLI", "relate serve --mcp", r"--mcp"),
    ("CLI", "extension (relate extension / relate run)", r"\"kind\": \"command\"|relate extension (install|check)"),
    ("Safety", "--read-only", r"--read-only"),
    ("Safety", "--safe", r"\"--safe\"|--safe\b"),
    ("Safety", "--timeout", r"--timeout"),
    ("Client", "Python relate-db", r"^\s*(import relate\b|from relate\b)"),
    ("Client", "Node @relate/relate", r"['\"]@relate/relate['\"]"),
    ("Client", "WASM @relate/relate-wasm", r"@relate/relate-wasm|engineUrl\('relate\.js'\)"),
    ("Cypher", "full-text index and SEARCH", r"FULLTEXT INDEX"),
    ("Cypher", "vector index and SEARCH", r"VECTOR INDEX"),
    ("Cypher", "hybrid search fused with WRRF", r"USING WRRF"),
    ("Cypher", "range or point index", r"CREATE (RANGE |POINT )?INDEX\b(?! .*FULLTEXT)"),
    ("Cypher", "constraints", r"CREATE CONSTRAINT|IS UNIQUE|IS NODE KEY"),
    ("Cypher", "explicit transactions and rollback", r"\.rollback\(|ROLLBACK\b|begin_transaction|\.begin\("),
    ("Cypher", "EXPLAIN or PROFILE", r"\bEXPLAIN\b|\bPROFILE\b"),
    ("Cypher", "variable-length or quantified paths", r"\[[a-z_]*:[A-Z_|]+\*\d*\.\.\d*\]|\]->?\s*\{\d*,\d+\}|\)\s*\{\d*,\d+\}\s*\("),
    ("Cypher", "shortest path", r"shortestPath|SHORTEST\b"),
    ("Cypher", "CALL subqueries", r"CALL\s*(\([^)]*\))?\s*\{"),
    ("Cypher", "LOAD CSV", r"LOAD CSV"),
    ("Cypher", "UNWIND batch writes", r"UNWIND \$rows"),
    ("Cypher", "parameters", r"--param\b|\$[a-z_]+\b"),
]


def tracked_files():
    listed = subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True, text=True, check=True).stdout.splitlines()
    chosen = [path for path in listed if path.startswith(SCANNED) and path not in SKIPPED and not path.startswith(COPY_ONLY) and path.endswith(SOURCE_SUFFIXES) and (ROOT / path).is_file()]
    return sorted(chosen, key=lambda path: (next(rank for rank, prefix in enumerate(PREFERRED + ("",)) if path.startswith(prefix)), path))


def first_hits(files, pattern):
    compiled = re.compile(pattern, re.MULTILINE)
    hits = []
    for path in files:
        try:
            text = (ROOT / path).read_text(errors="ignore")
        except OSError:
            continue
        match = compiled.search(text)
        if match:
            hits.append(f"{path}:{text.count(chr(10), 0, match.start()) + 1}")
    return hits


def main():
    files = tracked_files()
    lines = [
        "Relate capability families and where LinkMap's tracked source uses each (first match per file, product code first; README, docs, page copy in web/src/content/, results/ and built archives are not scanned)",
        f"scanned: {len(files)} tracked files under {', '.join(SCANNED)}",
        "",
    ]
    used = 0
    for group, name, pattern in FAMILIES:
        hits = first_hits(files, pattern)
        if hits:
            used += 1
            more = f" (+{len(hits) - 1} more files)" if len(hits) > 1 else ""
            lines.append(f"used      {group:7} {name}: {hits[0]}{more}")
        else:
            lines.append(f"not used  {group:7} {name}")
    lines += ["", f"used: {used} of {len(FAMILIES)} families"]
    OUTPUT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
